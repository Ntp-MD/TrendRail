// Signal hygiene filter: sports match-ups, lottery/gambling, and pure
// horoscopes are kept out of Central RAG ingestion and consensus, while
// authority-lane data and business/marketing/tech signals always pass.
// Fully offline: TypeScript modules load through the local transpiler and
// consensus runs against the deterministic local embedder.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(ROOT, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return load(
        base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`,
        mocks,
      );
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const hygiene = load("apps/web/lib/central-ingest/hygiene.ts");
const embeddings = load("apps/web/lib/central-rag/embeddings.ts");
const consensus = load("apps/web/lib/central-rag/consensus.ts");

const localEmbedder = (texts) => texts.map((text) => embeddings.embedTextLocal(text));

function assertClassification(input, expected) {
  assert.deepEqual(
    hygiene.classifySignalHygiene(input),
    expected,
    `classify ${JSON.stringify(input)}`,
  );
  assert.equal(
    hygiene.isOffTopicNoiseSignal(input),
    !expected.keep,
    `isOffTopicNoiseSignal ${JSON.stringify(input)}`,
  );
}

// ------------------------------------------------------------------ sports

test("sports match-ups and sports terms are rejected as sports_noise", () => {
  const rejected = [
    { title: "warriors vs nuggets" },
    { title: "Warriors vs Nuggets", lane: "media" },
    { title: "วอร์ริเออส์ พบ นักเก็ตส์" },
    { title: "lakers vs jazz", lane: "media" },
    { title: "ผลบอล พรีเมียร์ลีก" },
    { title: "Arsenal v Chelsea", lane: "media" },
    { title: "Man City vs Man United", lane: "media" },
    { title: "Liverpool vs. Tottenham", lane: "global" },
    { title: "ดูบอลสดคืนนี้ อาร์เซนอล พบ เชลซี พบ" },
    { title: "NBA scores and highlights tonight" },
    { title: "Alpha vs Beta", lane: "fast" },
    { title: "Alpha vs. Beta", lane: "fast" },
    { title: "Alpha vs Beta", sourceKey: "google_trends_th" },
    { title: "Morning sports roundup", summary: "ผลบอลพรีเมียร์ลีกเมื่อคืน" },
  ];
  for (const input of rejected) {
    assertClassification(input, { keep: false, reason: "sports_noise" });
  }
});

test("a generic vs title outside the fast lane and Google Trends is kept", () => {
  assertClassification(
    { title: "OpenAI vs Anthropic", lane: "media" },
    { keep: true, reason: "ok" },
  );
  assertClassification(
    { title: "Bangkok airport expansion opens new terminal" },
    { keep: true, reason: "ok" },
  );
});

// ------------------------------------------------- lottery / gambling / luck

test("lottery and gambling signals are rejected as lottery_gambling_noise", () => {
  const rejected = [
    { title: "ตรวจหวย เลขเด็ด" },
    { title: "Lottery results for Saturday draw" },
    { title: "แทงบอลออนไลน์ บาคาร่า สล็อต" },
    { title: "Morning roundup", summary: "ตรวจหวยเลขเด็ดงวดนี้" },
  ];
  for (const input of rejected) {
    assertClassification(input, { keep: false, reason: "lottery_gambling_noise" });
  }
});

test("pure horoscopes are rejected as horoscope_noise", () => {
  const rejected = [
    { title: "ดูดวงรายวัน" },
    { title: "ทำนายฝัน เลขมงคล" },
    { title: "ดวงรายวันประจำวันนี้" },
  ];
  for (const input of rejected) {
    assertClassification(input, { keep: false, reason: "horoscope_noise" });
  }
});

// ------------------------------------------------------- business overrides

test("Thai and English business/marketing/tech signals are kept", () => {
  const kept = [
    // Business override beats the พรีเมียร์ลีก sports term in the same title.
    { title: "แบรนด์เครื่องดื่มเปิดตัวแคมเปญสปอนเซอร์พรีเมียร์ลีก" },
    { title: "ธุรกิจค้าปลีกเร่งกลยุทธ์การตลาดอีคอมเมิร์ซรับผู้บริโภค" },
    { title: "Brand campaign lifts retail revenue as consumer demand grows" },
    { title: "AI startup raises revenue with SaaS fintech platform" },
    { title: "Premier League sponsorship campaign drives brand revenue" },
    { title: "ตลาดหุ้นวันนี้ นักลงทุนจับตายอดขายและเศรษฐกิจ" },
  ];
  for (const input of kept) {
    assertClassification(input, { keep: true, reason: "business_override" });
  }
});

test("authority lane always passes, even for otherwise noisy titles", () => {
  assertClassification(
    { title: "ผลบอล พรีเมียร์ลีก", lane: "authority" },
    { keep: true, reason: "authority_lane" },
  );
  assertClassification(
    { title: "ตรวจหวย เลขเด็ด", lane: "authority" },
    { keep: true, reason: "authority_lane" },
  );
});

// ---------------------------------------------------------------- consensus

function consensusSignal(overrides) {
  return {
    id: overrides.id,
    lane: "media",
    published_at: "2026-12-10T09:00:00.000Z",
    ingested_at: "2026-12-10T10:00:00.000Z",
    summary: "",
    ...overrides,
    canonical_url:
      overrides.canonical_url ?? `https://${overrides.source_domain}/news/${overrides.id}`,
    url: overrides.canonical_url ?? `https://${overrides.source_domain}/news/${overrides.id}`,
  };
}

const noisySignals = [
  consensusSignal({
    id: "sports-1",
    source_domain: "sports.example.com",
    source_tier: 1,
    title: "Warriors vs Nuggets tonight preview",
    summary: "NBA matchup preview with score predictions and highlights",
  }),
  consensusSignal({
    id: "sports-2",
    source_domain: "scores.example.net",
    source_tier: 2,
    title: "Warriors vs Nuggets tonight preview",
    summary: "NBA matchup preview with score predictions and highlights",
  }),
  consensusSignal({
    id: "lottery-1",
    source_domain: "luck.example.org",
    source_tier: 1,
    title: "ตรวจหวย เลขเด็ด",
    summary: "ตรวจหวยงวดนี้เลขเด็ดมาแรง",
  }),
];

const businessSignals = [
  consensusSignal({
    id: "biz-1",
    source_domain: "brandbuffet.in.th",
    source_tier: 1,
    title: "Thai brands shift marketing budgets to short video ads",
    summary:
      "Thai ecommerce brands are moving marketing budgets toward short video advertising because shoppable clips drive measurable sales growth",
  }),
  consensusSignal({
    id: "biz-2",
    source_domain: "techsauce.co",
    source_tier: 2,
    title: "Thai brands shift budgets to short video advertising",
    summary:
      "Ecommerce brands in Thailand are moving marketing budgets toward short video advertising, since shoppable clips drive measurable sales growth",
  }),
];

test("runConsensusClustering drops noisy signals before clustering or promotion", async () => {
  const onlyNoisy = await consensus.runConsensusClustering(noisySignals, {
    embedder: localEmbedder,
  });
  assert.deepEqual(onlyNoisy.clusters, [], "noisy-only input produces no clusters");
  assert.deepEqual(onlyNoisy.chunks, [], "noisy-only input produces no chunks");

  const mixed = await consensus.runConsensusClustering([...noisySignals, ...businessSignals], {
    embedder: localEmbedder,
  });
  const clusteredIds = mixed.clusters.flatMap((cluster) => cluster.signalIds);
  for (const noisy of noisySignals) {
    assert.ok(!clusteredIds.includes(noisy.id), `${noisy.id} never reaches a cluster`);
  }
  assert.ok(clusteredIds.includes("biz-1"), "business signal still clusters");
  assert.ok(clusteredIds.includes("biz-2"), "business signal still clusters");
  for (const chunk of mixed.chunks) {
    assert.doesNotMatch(chunk.title, /Warriors vs Nuggets/);
    assert.doesNotMatch(chunk.title, /ตรวจหวย/);
  }
});
