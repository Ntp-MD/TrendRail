// Thai -> English query expansion for central search: a broad Thai
// question must surface the English chunks that already exist instead of
// answering "no data". Offline: the deterministic local embedder and
// fake Supabase clients are injected, following central_hybrid_search.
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

const expansion = load("apps/web/lib/central-rag/query-expansion.ts");
const embeddings = load("apps/web/lib/central-rag/embeddings.ts");
const search = load("apps/web/lib/central-rag/search.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a client is injected");
    },
  },
});

const embed = (text) => embeddings.embedTextLocal(text);
const expandCentralQuery = expansion.expandCentralQuery;
const daysAgoIso = (days) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const EXAMPLE = "สรุปสัญญาณตลาดไทยและกำลังซื้อปีนี้";

test("example Thai question expands to include inflation, consumer spending, Thailand", () => {
  const expanded = expandCentralQuery(EXAMPLE);
  assert.ok(expanded.startsWith(EXAMPLE), `expanded must keep the original query first: ${expanded}`);
  assert.ok(expanded.includes("inflation"), `expected inflation in: ${expanded}`);
  assert.ok(expanded.includes("consumer spending"), `expected consumer spending in: ${expanded}`);
  assert.ok(expanded.includes("purchasing power"), `expected purchasing power in: ${expanded}`);
  assert.ok(expanded.includes("Thailand"), `expected Thailand in: ${expanded}`);
  assert.ok(expanded.length > EXAMPLE.length, "expansion appends synonyms");
  assert.ok(expanded.length <= 400, `capped at 400 chars, got ${expanded.length}`);
});

test("Thai glossary terms expand to their English synonyms", () => {
  const cases = [
    ["เงินเฟ้อ", ["inflation", "consumer prices"]],
    ["เศรษฐกิจ", ["economy", "GDP growth"]],
    ["จีดีพี", ["GDP growth"]],
    ["ผู้บริโภค", ["consumer"]],
    ["อินเทอร์เน็ต", ["internet", "online", "digital"]],
    ["ค่าเงินบาท", ["exchange rate", "THB"]],
    ["การตลาด", ["marketing"]],
    ["แบรนด์", ["brand"]],
    ["โฆษณา", ["advertising"]],
    ["อีคอมเมิร์ซ", ["ecommerce"]],
    ["ค้าปลีก", ["retail"]],
    ["เทรนด์", ["trend"]],
  ];
  for (const [term, synonyms] of cases) {
    const expanded = expandCentralQuery(term);
    for (const synonym of synonyms) {
      assert.ok(expanded.includes(synonym), `${term}: expected ${synonym} in ${expanded}`);
    }
  }
});

test("reverse: English keys expand to Thai, case-insensitively", () => {
  assert.ok(expandCentralQuery("inflation").includes("เงินเฟ้อ"));
  assert.ok(expandCentralQuery("INFLATION").includes("เงินเฟ้อ"), "matching is case-insensitive");
  assert.ok(expandCentralQuery("consumer spending").includes("กำลังซื้อ"));
  assert.ok(expandCentralQuery("GDP growth").includes("เศรษฐกิจ"));
  assert.ok(expandCentralQuery("gdp").includes("GDP growth"));
  assert.ok(expandCentralQuery("Thailand").includes("ไทย"));
  assert.ok(expandCentralQuery("ecommerce").includes("อีคอมเมิร์ซ"));
});

test("synonyms are de-duplicated across overlapping terms", () => {
  // ตลาดไทย and ตลาด both map to "Thailand market" / "marketing".
  const expanded = expandCentralQuery("ตลาดไทย ตลาด");
  assert.equal(expanded.split("Thailand market").length - 1, 1, `duplicate synonym: ${expanded}`);
  assert.equal(expanded.split("marketing").length - 1, 1, `duplicate synonym: ${expanded}`);
});

test("unmatched query is returned unchanged", () => {
  assert.equal(expandCentralQuery("ราคาทุเรียนบนดาวอังคาร"), "ราคาทุเรียนบนดาวอังคาร");
  assert.equal(expandCentralQuery("quantum banana telescope"), "quantum banana telescope");
  assert.equal(expandCentralQuery(""), "");
  assert.equal(expandCentralQuery("Bangkok MRT fare hike"), "Bangkok MRT fare hike");
});

test("output is capped at 400 chars", () => {
  const allTerms =
    "กำลังซื้อ เงินเฟ้อ เศรษฐกิจ จีดีพี ตลาดไทย ผู้บริโภค อินเทอร์เน็ต ค่าเงิน การตลาด แบรนด์ โฆษณา อีคอมเมิร์ซ ค้าปลีก เทรนด์ ไทย";
  const expanded = expandCentralQuery(`${allTerms} ${allTerms} ${allTerms} ${allTerms}`);
  assert.ok(expanded.length <= 400, `expected <= 400 chars, got ${expanded.length}`);

  const longMatched = expandCentralQuery("เงินเฟ้อ ".repeat(80));
  assert.ok(longMatched.length <= 400, `expected <= 400 chars, got ${longMatched.length}`);

  // A matched query under the cap still gains its synonyms within 400 chars.
  const underCap = expandCentralQuery("เงินเฟ้อ ".repeat(30));
  assert.ok(underCap.length <= 400, `expected <= 400 chars, got ${underCap.length}`);
  assert.ok(underCap.includes("inflation"), "synonyms are appended under the cap");
});

test("rankCentralChunks scores an English inflation chunk above MIN_SEMANTIC_SCORE for the expanded Thai query", () => {
  const expanded = expandCentralQuery(EXAMPLE);
  const title = "Thailand inflation and consumer spending outlook";
  const summary =
    "World Bank Thailand inflation consumer prices purchasing power consumer spending " +
    "GDP growth economy Thailand market marketing outlook for this year";
  const inflationChunk = {
    id: uuid(7001),
    cluster_key: "thailand-inflation-outlook",
    title,
    summary,
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 3,
    has_tier1_authority: true,
    is_evergreen: false,
    sources: [],
    published_at: daysAgoIso(1),
    embedding: embed(`${title} ${summary}`),
  };

  const ranked = search.rankCentralChunks([inflationChunk], expanded, embed(expanded), {
    now: NOW,
    limit: 8,
  });
  assert.equal(ranked.length, 1, "expanded query must rank the English inflation chunk");
  assert.equal(ranked[0].id, inflationChunk.id);
  assert.ok(
    ranked[0].semantic_score > search.MIN_SEMANTIC_SCORE,
    `semantic_score ${ranked[0].semantic_score} must exceed MIN_SEMANTIC_SCORE ${search.MIN_SEMANTIC_SCORE}`,
  );
});

test("searchCentralKnowledge embeds and sends the expanded query to the RPC", async () => {
  const rpcCalls = [];
  const embeddedTexts = [];
  const fakeDb = {
    async rpc(fn, args) {
      rpcCalls.push([fn, args]);
      return { data: [], error: null };
    },
    from() {
      throw new Error("from() must not be used without includeEmerging");
    },
  };

  const results = await search.searchCentralKnowledge(EXAMPLE, {
    client: fakeDb,
    limit: 8,
    now: NOW,
    embedder: (texts) => {
      embeddedTexts.push(...texts);
      return texts.map((text) => embed(text));
    },
  });

  assert.deepEqual(results, []);
  assert.equal(embeddedTexts.length, 1);
  assert.ok(embeddedTexts[0].startsWith(EXAMPLE), "embedder receives the original query first");
  assert.ok(embeddedTexts[0].includes("inflation"), `embedder sees expansion: ${embeddedTexts[0]}`);
  assert.ok(embeddedTexts[0].includes("consumer spending"));

  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0][0], "search_central_knowledge", "RPC name unchanged");
  const args = rpcCalls[0][1];
  assert.equal(args.p_query, embeddedTexts[0], "RPC lexical matching uses the expanded query");
  assert.ok(args.p_query.includes("Thailand"));
  assert.equal(args.p_query.length <= 400, true);
  assert.equal(args.p_embedding.slice(1, -1).split(",").length, 768, "pgvector literal, 768-d");
  // The embedding sent to the RPC is the embedding of the expanded query.
  const expectedLiteral = `[${embed(embeddedTexts[0]).map((v) => String(Number(v.toFixed(6)))).join(",")}]`;
  assert.equal(args.p_embedding, expectedLiteral);
});
