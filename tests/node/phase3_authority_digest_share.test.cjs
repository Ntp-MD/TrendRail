// Phase 3: authority open-data evergreen fact cards, Pantip pain-point
// pipeline, hierarchical weekly digest, and the viral share page badge/CTA.
// Fully offline: fake fetch responses and in-memory stores back the real
// modules, loaded through the TypeScript transpiler like the Phase 2 suite.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T12:00:00.000Z");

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
      return load(base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`, mocks);
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const SERVER_MOCK = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a store is injected");
    },
  },
};

const authority = load("apps/web/lib/central-rag/authority-ingest.ts", SERVER_MOCK);
const painPoints = load("apps/web/lib/central-rag/pain-points.ts", SERVER_MOCK);
const weeklyDigest = load("apps/web/lib/central-rag/weekly-digest.ts", SERVER_MOCK);

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function jsonResponse(payload, status = 200) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => (typeof payload === "string" ? payload : JSON.stringify(payload)),
  };
}

function assertFactCardComplete(card, label) {
  assert.equal(card.is_evergreen, true, `${label}: is_evergreen`);
  assert.equal(card.lane, "authority", `${label}: lane`);
  assert.equal(card.confidence_tier, "high_consensus", `${label}: confidence_tier`);
  assert.equal(card.has_tier1_authority, true, `${label}: has_tier1_authority`);
  assert.equal(card.expires_at, null, `${label}: evergreen rows never expire`);
  const meta = card.metadata;
  assert.ok(meta, `${label}: metadata present`);
  assert.ok(Number.isFinite(meta.year) && meta.year >= 2000, `${label}: metadata.year = ${meta.year}`);
  assert.ok(String(meta.unit ?? "").trim().length > 0, `${label}: metadata.unit`);
  assert.ok(String(meta.source_name ?? "").trim().length > 0, `${label}: metadata.source_name`);
  assert.ok(/^https:\/\//.test(String(meta.source_url ?? "")), `${label}: metadata.source_url = ${meta.source_url}`);
  assert.ok(String(meta.indicator_code ?? "").trim().length > 0, `${label}: metadata.indicator_code`);
  // The same metadata must survive in the human-readable summary/sources,
  // because central_knowledge_chunks has no metadata column.
  assert.ok(card.summary.includes(meta.indicator_code), `${label}: summary carries indicator_code`);
  assert.ok(card.summary.includes(String(meta.year)), `${label}: summary carries year`);
  assert.ok(card.summary.includes(meta.source_name), `${label}: summary carries source_name`);
  assert.equal(card.sources.length, 1, `${label}: single authoritative source`);
  assert.ok(/^https:\/\//.test(card.sources[0].url), `${label}: sources[0].url`);
  assert.equal(card.embedding.length, 768, `${label}: 768-d embedding`);
}

// ------------------------------------------- (a) authority evergreen cards

function worldBankPayload(code, rows) {
  return [
    { page: 1, pages: 1, total: rows.length },
    rows.map(([date, value]) => ({
      indicator: { id: code, value: code },
      country: { id: "TH", value: "Thailand" },
      date: String(date),
      value,
      unit: "",
    })),
  ];
}

test("(a) World Bank + Frankfurter + ETDA/DBD CSV cards carry 100% metadata", () => {
  const combinedRows = [
    { indicator: { id: "NY.GDP.MKTP.KD.ZG" }, date: "2023", value: 2.8 },
    { indicator: { id: "NY.GDP.MKTP.KD.ZG" }, date: "2025", value: 2.83 },
    { indicator: { id: "NY.GDP.MKTP.KD.ZG" }, date: "2026", value: null },
    { indicator: { id: "IT.NET.USER.ZS" }, date: "2024", value: 91.2 },
    { indicator: { id: "FP.CPI.TOTL.ZG" }, date: "2025", value: 0.9 },
  ];
  const wbCards = authority.parseWorldBankIndicators([{ page: 1 }, combinedRows], NOW);
  assert.equal(wbCards.length, 3, "one card per World Bank indicator");
  assert.deepEqual(
    wbCards.map((card) => card.metadata.indicator_code).sort(),
    ["FP.CPI.TOTL.ZG", "IT.NET.USER.ZS", "NY.GDP.MKTP.KD.ZG"],
  );
  const gdp = wbCards.find((card) => card.metadata.indicator_code === "NY.GDP.MKTP.KD.ZG");
  assert.equal(gdp.metadata.year, 2025, "latest non-null observation wins");
  assert.equal(gdp.metadata.value, 2.83);
  assert.equal(gdp.metadata.unit, "%");
  assert.equal(gdp.metadata.source_name, "World Bank");
  for (const card of wbCards) assertFactCardComplete(card, `worldbank:${card.metadata.indicator_code}`);

  // Per-indicator parser + URL builders.
  const single = authority.parseWorldBankIndicator(
    worldBankPayload("FP.CPI.TOTL.ZG", [[2024, 1.4], [2025, 0.9]]),
    authority.WORLD_BANK_TH_INDICATORS[2],
    NOW,
  );
  assert.equal(single.length, 1);
  assertFactCardComplete(single[0], "worldbank:single");
  assert.ok(authority.buildWorldBankIndicatorUrl("NY.GDP.MKTP.KD.ZG").includes("NY.GDP.MKTP.KD.ZG"));
  assert.ok(authority.buildWorldBankIndicatorUrl("NY.GDP.MKTP.KD.ZG").startsWith("https://api.worldbank.org/v2/"));

  const fxCards = authority.parseFrankfurterLatest(
    { amount: 1, base: "USD", date: "2026-12-10", rates: { THB: 35.42 } },
    NOW,
  );
  assert.equal(fxCards.length, 1);
  assertFactCardComplete(fxCards[0], "frankfurter");
  assert.equal(fxCards[0].metadata.indicator_code, "USD-THB");
  assert.equal(fxCards[0].metadata.unit, "THB per USD");
  assert.equal(fxCards[0].metadata.year, 2026);
  assert.equal(fxCards[0].metadata.source_url, "https://api.frankfurter.dev/v1/latest?base=USD&symbols=THB");
  assert.deepEqual(authority.parseFrankfurterLatest({ rates: {} }, NOW), []);

  const csv = [
    "title,year,value,unit,indicator_code,source_url",
    '"Dried fruit exports, packaged",2024,1234,"kg, bulk",DBD-EXPORT,https://data.dbd.go.th/exports',
    "Registered e-marketplaces,2025,42,operators,ETDA-REG,https://www.etda.or.th/registry",
    ",2025,999,operators,BROKEN,https://example.com/broken",
  ].join("\n");
  const csvCards = authority.parseOpenDataCsvToFactCards(csv, {
    now: NOW,
    sourceName: "ETDA/DBD open data",
    sourceUrl: "https://data.go.th/",
  });
  assert.equal(csvCards.length, 2, "rows without a title are skipped, quoted commas survive");
  for (const card of csvCards) assertFactCardComplete(card, `csv:${card.metadata.indicator_code}`);
  assert.equal(csvCards[0].metadata.unit, "kg, bulk");
  assert.equal(csvCards[0].metadata.indicator_code, "DBD-EXPORT");
  assert.equal(csvCards[0].metadata.source_url, "https://data.dbd.go.th/exports");
  assert.equal(csvCards[0].metadata.year, 2024);
});

test("(a) runAuthorityIngest isolates a failing indicator and upserts the rest", async () => {
  const upserted = [];
  const store = {
    async upsertFactCards(cards) {
      upserted.push(...cards);
      return cards.length;
    },
  };
  const fetchImpl = async (url) => {
    if (url.includes("IT.NET.USER.ZS")) return jsonResponse("boom", 500);
    if (url.includes("api.frankfurter.dev")) {
      return jsonResponse({ base: "USD", date: "2026-12-10", rates: { THB: 35.1 } });
    }
    if (url.includes("NY.GDP")) return jsonResponse(worldBankPayload("NY.GDP.MKTP.KD.ZG", [[2025, 2.8]]));
    if (url.includes("FP.CPI")) return jsonResponse(worldBankPayload("FP.CPI.TOTL.ZG", [[2025, 0.9]]));
    throw new Error(`unexpected url ${url}`);
  };
  const result = await authority.runAuthorityIngest({ fetchImpl, store, now: NOW });
  assert.equal(result.ok, false, "one failed source flips ok but never blocks siblings");
  assert.equal(result.totalCards, 3, "GDP + CPI + Frankfurter");
  assert.equal(result.upserted, 3);
  assert.equal(upserted.length, 3);
  for (const card of upserted) assertFactCardComplete(card, `run:${card.metadata.indicator_code}`);
  const failed = result.sources.find((source) => source.error !== null);
  assert.ok(failed && failed.source_key.includes("IT.NET.USER.ZS"), JSON.stringify(result.sources));
});

test("(a) supabase authority store upserts on cluster_key without a metadata column", async () => {
  const calls = [];
  const fakeDb = {
    from(table) {
      return {
        upsert(rows, options) {
          calls.push([table, rows, options]);
          return {
            select: async () => ({ data: rows.map((row) => ({ cluster_key: row.cluster_key })), error: null }),
          };
        },
      };
    },
  };
  const store = authority.createSupabaseAuthorityIngestStore(fakeDb);
  const [card] = authority.parseFrankfurterLatest({ base: "USD", date: "2026-12-10", rates: { THB: 35.1 } }, NOW);
  assert.equal(await store.upsertFactCards([card]), 1);
  const [table, rows, options] = calls[0];
  assert.equal(table, "central_knowledge_chunks");
  assert.deepEqual(options, { onConflict: "cluster_key" });
  assert.ok(!("metadata" in rows[0]), "metadata is folded into summary/sources, not a column");
  assert.ok(String(rows[0].embedding).startsWith("["));
  assert.equal(rows[0].is_evergreen, true);
  assert.equal(rows[0].lane, "authority");
});

// ---------------------------------------------- (b) Pantip pain-point cards

function rssXml(items) {
  const body = items
    .map(
      (item) =>
        `<item><title>${item.title}</title><link>${item.link}</link>` +
        `<description>${item.description ?? ""}</description><pubDate>${item.pubDate ?? ""}</pubDate></item>`,
    )
    .join("");
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>GNews</title>${body}</channel></rss>`;
}

const PAIN_FIXTURES = {
  beauty: [
    { title: "เซรั่มใช้แล้วสิวขึ้นหนักมาก", link: "https://pantip.com/topic/1", description: "ซื้อเซรั่มมาใช้สองสัปดาห์ สิวเห่อเต็มหน้า", pubDate: "Wed, 09 Dec 2026 08:00:00 GMT" },
    { title: "ลิปสติกสีเพี้ยนจากรีวิว", link: "https://pantip.com/topic/2", description: "สีจริงไม่ตรงกับภาพรีวิวเลย", pubDate: "Tue, 08 Dec 2026 08:00:00 GMT" },
  ],
  food: [
    { title: "สั่งอาหารรอเกินชั่วโมง", link: "https://pantip.com/topic/1", description: "duplicate of beauty link for dedupe check", pubDate: "Wed, 09 Dec 2026 09:00:00 GMT" },
    { title: "เบเกอรี่ขนมปังแข็งเหมือนหิน", link: "https://pantip.com/topic/3", description: "ขนมปังซาวร์โดว์แข็งมาก", pubDate: "Wed, 09 Dec 2026 10:00:00 GMT" },
  ],
  tech: [
    { title: "มือถือแบตหมดเร็วผิดปกติ", link: "https://pantip.com/topic/4", description: "แบตไหลทั้งที่ไม่ได้เปิดแอปอะไร", pubDate: "Wed, 09 Dec 2026 11:00:00 GMT" },
  ],
  finance: [
    { title: "ค่าธรรมเนียมธนาคารโหดมาก", link: "https://pantip.com/topic/5", description: "โดนค่าธรรมเนียมหลายรอบในเดือนเดียว", pubDate: "Wed, 09 Dec 2026 12:00:00 GMT" },
  ],
  ecommerce: [
    { title: "สั่งของออนไลน์ได้ของไม่ตรงปก", link: "https://pantip.com/topic/6", description: "รอขนส่งนานและได้สินค้าผิดรุ่น", pubDate: "Wed, 09 Dec 2026 13:00:00 GMT" },
    { title: "ไม่มีลิงก์ต้องถูกข้าม", link: "", description: "broken", pubDate: "Wed, 09 Dec 2026 14:00:00 GMT" },
  ],
};

test("(b) Pain-Point extraction works across all five Thai marketing categories", () => {
  assert.deepEqual([...painPoints.PAIN_POINT_CATEGORIES].sort(), [
    "beauty",
    "ecommerce",
    "finance",
    "food",
    "tech",
  ]);
  for (const category of painPoints.PAIN_POINT_CATEGORIES) {
    const cards = painPoints.parsePantipPainPoints(rssXml(PAIN_FIXTURES[category]), category);
    assert.ok(cards.length >= 1, `${category}: expected cards`);
    for (const card of cards) {
      assert.equal(card.category, category);
      assert.ok(card.painPoint.length > 0, `${category}: painPoint`);
      assert.ok(card.quoteSnippet.length > 0, `${category}: quoteSnippet`);
      assert.ok(/^https:\/\//.test(card.sourceUrl), `${category}: sourceUrl`);
      assert.ok(card.publishedAt === null || !Number.isNaN(Date.parse(card.publishedAt)), `${category}: publishedAt`);
    }
    const row = painPoints.painPointCardToRawSignal(cards[0]);
    assert.equal(row.source_key, "gnews_th_pantip");
    assert.equal(row.lane, "fast");
    assert.equal(row.metadata.kind, "pain_point");
    assert.equal(row.metadata.category, category);
    assert.ok(painPoints.buildPainPointCategoryUrl(category).includes("site%3Apantip.com") || painPoints.buildPainPointCategoryUrl(category).includes("pantip"));
  }
  assert.deepEqual(painPoints.parsePantipPainPoints("not xml", "beauty"), []);
});

test("(b) runPainPointIngest isolates one failing category (zero-crash siblings)", async () => {
  const rows = [];
  const store = {
    async upsertSignals(next) {
      rows.push(...next);
      return next.length;
    },
  };
  const categoryByKeyword = [
    ["เครื่องสำอาง", "beauty"],
    ["ร้านอาหาร", "food"],
    ["มือถือ", "tech"],
    ["ธนาคาร", "finance"],
    ["ช้อปปิ้งออนไลน์", "ecommerce"],
  ];
  const fetchImpl = async (url) => {
    const decoded = decodeURIComponent(url);
    const hit = categoryByKeyword.find(([keyword]) => decoded.includes(keyword));
    assert.ok(hit, `unexpected url ${decoded}`);
    if (hit[1] === "tech") return jsonResponse("boom", 500);
    return jsonResponse(rssXml(PAIN_FIXTURES[hit[1]]));
  };
  const result = await painPoints.runPainPointIngest({
    fetchImpl,
    store,
    now: NOW,
    sleepImpl: async () => {},
    throttleMs: 0,
  });
  assert.equal(result.ok, false);
  assert.equal(result.totals.categories, 5);
  assert.equal(result.totals.failed, 1);
  assert.equal(result.categories.find((entry) => entry.category === "tech").error.includes("500"), true);
  assert.ok(result.totals.inserted > 0, "surviving categories still upsert");
  assert.equal(rows.length, result.totals.inserted, "duplicate canonical URLs are deduped before upsert");
  for (const row of rows) {
    assert.equal(row.source_key, "gnews_th_pantip");
    assert.equal(row.lane, "fast");
    assert.ok(painPoints.PAIN_POINT_CATEGORIES.includes(row.metadata.category));
    assert.ok(row.content_hash.length === 64);
  }
  assert.ok(rows.some((row) => row.metadata.category === "beauty"));
  assert.ok(!rows.some((row) => row.metadata.category === "tech"), "failed category contributes no rows");
});

// ------------------------------------------------- (c) weekly digest build

function digestSource(over = {}) {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    cluster_key: "some-cluster",
    title: "Thai skincare brands launch serum lines",
    summary:
      "Skincare and serum lipstick beauty brands in Thailand report strong demand. ".repeat(10),
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 3,
    raw_signal_count: 5,
    has_tier1_authority: true,
    is_evergreen: false,
    sources: [
      {
        title: "BrandBuffet skincare",
        url: "https://brandbuffet.in.th/skincare",
        source_domain: "brandbuffet.in.th",
        source_tier: 1,
        published_at: "2026-12-09T09:00:00.000Z",
      },
    ],
    published_at: "2026-12-09T09:00:00.000Z",
    ...over,
  };
}

function digestFixtures() {
  const chunks = [];
  for (let i = 0; i < 4; i += 1) {
    chunks.push(
      digestSource({
        id: `00000000-0000-4000-8000-00000000000${i}`,
        cluster_key: `beauty-cluster-${i}`,
        title: `Skincare serum launch round ${i + 1} in Thailand`,
      }),
    );
  }
  for (let i = 0; i < 4; i += 1) {
    chunks.push(
      digestSource({
        id: `10000000-0000-4000-8000-00000000000${i}`,
        cluster_key: `food-cluster-${i}`,
        title: `Bakery restaurant menu update round ${i + 1}`,
        summary: "Bakery and restaurant food brands report lunch demand growth in Bangkok. ".repeat(10),
        confidence_tier: i % 2 === 0 ? "high_consensus" : "corroborated",
      }),
    );
  }
  for (let i = 0; i < 4; i += 1) {
    chunks.push(
      digestSource({
        id: `20000000-0000-4000-8000-00000000000${i}`,
        cluster_key: `finance-cluster-${i}`,
        title: `Banking fintech investment round ${i + 1}`,
        summary: "Banking insurance investment and fintech finance providers in Thailand grow. ".repeat(10),
      }),
    );
  }
  // Excluded: wrong tier, evergreen, and an existing digest chunk.
  chunks.push(digestSource({ cluster_key: "emerging-one", confidence_tier: "emerging" }));
  chunks.push(digestSource({ cluster_key: "evergreen-one", is_evergreen: true }));
  chunks.push(digestSource({ cluster_key: "digest-2026-W49-beauty" }));
  return chunks;
}

test("(c) Weekly Digest compresses source chars by >= 50% with 90-day TTL", () => {
  const build = weeklyDigest.buildWeeklyDigests(digestFixtures(), { now: NOW });
  assert.equal(build.sourceChunkCount, 12, "only high_consensus/corroborated non-evergreen chunks");
  assert.equal(build.chunks.length, 3, "beauty + food + finance industries");
  assert.ok(build.reductionRatio >= 0.5, `reduction ${(build.reductionRatio * 100).toFixed(1)}%`);
  assert.ok(build.digestChars <= build.sourceChars * 0.5, `${build.digestChars} <= 50% of ${build.sourceChars}`);
  const expectedExpiry = new Date(NOW.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString();
  for (const chunk of build.chunks) {
    assert.match(chunk.cluster_key, /^digest-\d{4}-W\d{2}-(beauty|food|finance)$/, chunk.cluster_key);
    assert.equal(chunk.lane, "media");
    assert.equal(chunk.confidence_tier, "high_consensus");
    assert.equal(chunk.is_evergreen, false);
    assert.equal(chunk.expires_at, expectedExpiry);
    assert.ok(chunk.embedding.length === 768);
    assert.ok(chunk.source_count >= 1 && chunk.raw_signal_count >= 1);
  }
  const keys = build.chunks.map((chunk) => chunk.cluster_key);
  assert.equal(new Set(keys).size, keys.length, "one digest chunk per industry");
  assert.ok(keys.includes("digest-2026-W50-food") || /digest-2026-W\d{2}-food/.test(keys.join(" ")), keys.join(","));
  assert.equal(weeklyDigest.formatDigestClusterKey(NOW, "food"), keys.find((k) => k.endsWith("-food")));
});

test("(c) runWeeklyDigest upserts digests and calls prune_expired_raw_signals", async () => {
  const calls = { list: [], upsert: [], prune: 0 };
  const store = {
    async listRecentChunks(options) {
      calls.list.push(options);
      return digestFixtures();
    },
    async upsertChunks(chunks) {
      calls.upsert.push(chunks);
      return chunks.length;
    },
    async pruneExpiredRawSignals() {
      calls.prune += 1;
      return 7;
    },
  };
  const result = await weeklyDigest.runWeeklyDigest({ store, now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.sourceChunks, 12);
  assert.equal(result.industries, 3);
  assert.equal(result.chunksUpserted, 3);
  assert.ok(result.reductionRatio >= 0.5);
  assert.equal(result.prunedRawSignals, 7);
  assert.equal(calls.prune, 1, "prune_expired_raw_signals must run every pass");
  assert.ok(calls.upsert[0].every((chunk) => chunk.cluster_key.startsWith("digest-")));
  const libSource = readWeb("apps/web/lib/central-rag/weekly-digest.ts");
  assert.ok(libSource.includes('"prune_expired_raw_signals"'), "supabase store calls the prune RPC");
  assert.ok(libSource.includes("central_knowledge_chunks"));
});

test("(c) supabase weekly-digest store prunes via prune_expired_raw_signals RPC", async () => {
  const rpcCalls = [];
  const fromCalls = [];
  function queryBuilder(rows) {
    const builder = {
      select: () => builder,
      in: () => builder,
      eq: () => builder,
      gte: () => builder,
      order: () => builder,
      limit: () => builder,
      then(resolve) {
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  }
  const fakeDb = {
    from(table) {
      fromCalls.push(table);
      return queryBuilder([]);
    },
    async rpc(fn) {
      rpcCalls.push(fn);
      return { data: 3, error: null };
    },
  };
  const store = weeklyDigest.createSupabaseWeeklyDigestStore(fakeDb);
  assert.deepEqual(await store.listRecentChunks({ since: NOW.toISOString(), limit: 5 }), []);
  assert.equal(fromCalls[0], "central_knowledge_chunks");
  assert.equal(await store.pruneExpiredRawSignals(), 3);
  assert.deepEqual(rpcCalls, ["prune_expired_raw_signals"]);
});

// ---------------------------------------------------- (d) share page & wiring

test("(d) /share/[token] shows Consensus Badge + free-chat CTA with no private-chunk access", () => {
  const page = readWeb("apps/web/app/share/[token]/page.tsx");
  assert.ok(page.includes("สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว"), "Consensus Badge copy");
  assert.ok(page.includes('from "@/components/ui/badge"'), "shadcn Badge primitive");
  assert.ok(page.includes("<Badge"), "Badge rendered");
  assert.ok(page.includes("ลองถาม Raily ฟรี ไม่ต้องสมัคร"), "Free Chat CTA copy");
  assert.ok(page.includes('href="/chat?from=share"'), "CTA links to /chat?from=share");
  assert.ok(!page.includes("workspace_knowledge_chunks"), "share page must never touch private workspace chunks");
  assert.ok(!page.includes("!important"), "no !important");
  assert.ok(!/z-\[|zIndex|style=\{\{/.test(page), "no hardcoded z-index or static inline styles");
  const buttons = [...page.matchAll(/<button\b[^>]*>/gi)];
  for (const button of buttons) assert.ok(/\btype="/.test(button[0]), `button missing type: ${button[0]}`);
  // Consensus section styling lives in the scoped layer with symmetric padding.
  const scoped = readWeb("apps/web/public/assets/css/scoped.css");
  assert.ok(scoped.includes(".share-document .share-consensus"), "scoped share-consensus rule");
  assert.ok(/\.share-consensus \{[^}]*padding: var\(--space-4\)/.test(scoped), "symmetric padding token");
  // English translations exist for the new strings.
  const i18n = readWeb("apps/web/lib/i18n.ts");
  assert.ok(i18n.includes('"ลองถาม Raily ฟรี ไม่ต้องสมัคร": "Try Raily free'));
  assert.ok(i18n.includes("สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว: \"Verified public market signals\""));
});

test("Phase 3 cron routes + proxy + vercel wiring use the central cron auth pattern", () => {
  const proxy = readWeb("apps/web/proxy.ts");
  for (const routePath of ["/api/cron/authority-ingest", "/api/cron/pain-points", "/api/cron/weekly-digest"]) {
    assert.ok(proxy.includes(`["${routePath}", "GET"]`), `proxy allows GET ${routePath}`);
  }
  const vercel = JSON.parse(readWeb("apps/web/vercel.json"));
  for (const routePath of ["/api/cron/authority-ingest", "/api/cron/weekly-digest"]) {
    assert.ok(
      vercel.crons.some((cron) => cron.path === routePath),
      `vercel.json schedules ${routePath}`,
    );
  }
  const expectations = [
    ["apps/web/app/api/cron/authority-ingest/route.ts", "runAuthorityIngest", "authority_ingest_unavailable"],
    ["apps/web/app/api/cron/pain-points/route.ts", "runPainPointIngest", "pain_points_unavailable"],
    ["apps/web/app/api/cron/weekly-digest/route.ts", "runWeeklyDigest", "weekly_digest_unavailable"],
  ];
  for (const [file, runner, errorCode] of expectations) {
    const route = readWeb(file);
    assert.match(route, /export const runtime = "nodejs"/, file);
    assert.match(route, /export const maxDuration = 60/, file);
    assert.ok(route.includes("timingSafeEqual"), `${file}: timing-safe secret check`);
    assert.ok(route.includes("CRON_SECRET"), `${file}: CRON_SECRET`);
    assert.ok(route.includes('"localhost"') && route.includes('"127.0.0.1"'), `${file}: localhost-dev fallback`);
    assert.ok(route.includes('"Cache-Control": "no-store"'), `${file}: no-store`);
    assert.ok(route.includes(runner), `${file}: calls ${runner}`);
    assert.ok(route.includes(errorCode), `${file}: 503 error code`);
    assert.ok(route.includes("export async function GET"), `${file}: GET handler`);
  }
  const authorityLib = readWeb("apps/web/lib/central-rag/authority-ingest.ts");
  for (const code of ["NY.GDP.MKTP.KD.ZG", "IT.NET.USER.ZS", "FP.CPI.TOTL.ZG"]) {
    assert.ok(authorityLib.includes(code), `authority lib fetches ${code}`);
  }
  assert.ok(authorityLib.includes("https://api.frankfurter.dev/v1/latest?base=USD&symbols=THB"));
  assert.ok(authorityLib.includes("parseOpenDataCsvToFactCards"));
  assert.ok(authorityLib.includes("Promise.allSettled"));
  const painLib = readWeb("apps/web/lib/central-rag/pain-points.ts");
  assert.ok(painLib.includes("site:pantip.com"));
  assert.ok(painLib.includes("gnews_th_pantip"));
  assert.ok(painLib.includes("Promise.allSettled"));
});

test("Phase 2 build fixes are present (fusion overload, persona guard, SQL comma)", () => {
  const fusion = readWeb("apps/web/lib/workspace-rag/fusion-router.ts");
  assert.ok(fusion.includes("options?: RunFusionQueryOptions"), "overload parameter is optional");
  assert.ok(!/options: RunFusionQueryOptions = \{\}/.test(fusion.split("export async function runFusionQuery(")[0].split("\n").slice(-8).join("\n")), "overload has no default");
  const persona = readWeb("apps/web/lib/workspace-rag/persona-matcher.ts");
  assert.ok(persona.includes("cleanString(persona?.category)"), "null-safe persona guard");
  assert.ok(!persona.includes("String(persona.category)"), "no unguarded persona.category access");
  const sql = readWeb("supabase/migrations/20261210030000_phase2_private_workspace_rag.sql");
  assert.match(sql, /\),\s*ranked as \(/, "missing comma after scored CTE is fixed");
});
