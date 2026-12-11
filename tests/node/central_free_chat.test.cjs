// Phase 1.2/1.3 precision fixes + Phase 1.4 free no-login chat: RSS
// boilerplate stripping, anchor-verified anti-chaining clustering, the
// emerging-signal relevance floor, Consensus Receipts built only from
// verified HTTPS sources, the per-IP daily quota gate, and honest
// abstention when no verified data exists. Fully offline: fake Supabase
// clients, module mocks, and the deterministic local embedder are injected.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T12:00:00.000Z");
const CHAT_NOW = new Date("2026-12-11T09:00:00.000Z");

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

const embeddings = load("apps/web/lib/central-rag/embeddings.ts");
const consensus = load("apps/web/lib/central-rag/consensus.ts");
const search = load("apps/web/lib/central-rag/search.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a client is injected");
    },
  },
});

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const daysAgoIso = (days) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

// --------------------------------------------------------------- RSS tails

test("stripRssBoilerplate removes WordPress RSS tails and keeps the body", () => {
  const body = "OpenAI เปิดตัว ChatGPT รุ่นใหม่ที่ตอบภาษาไทยได้ลื่นไหลสำหรับผู้ใช้ในประเทศไทย";

  const withPostTail = `${body} The post OpenAI เปิดตัว ChatGPT รุ่นใหม่ appeared first on BrandBuffet.`;
  assert.equal(consensus.stripRssBoilerplate(withPostTail), body);

  const withContinueTail = `${body} Continue reading OpenAI เปิดตัว ChatGPT รุ่นใหม่ →`;
  assert.equal(consensus.stripRssBoilerplate(withContinueTail), body);

  const plain = "แบรนด์ไทยทุ่มงบโฆษณาวิดีโอสั้นในไตรมาสนี้";
  assert.equal(consensus.stripRssBoilerplate(plain), plain);
  assert.equal(consensus.stripRssBoilerplate(""), "");
  assert.equal(consensus.stripRssBoilerplate(null), "");
});

// ---------------------------------------------- title entities & anti-chain

function signal(over) {
  const url = over.canonical_url ?? `https://${over.source_domain}/news/${over.id.slice(-4)}`;
  return {
    lane: "media",
    published_at: "2026-12-10T09:00:00.000Z",
    ingested_at: "2026-12-10T10:00:00.000Z",
    summary: "",
    ...over,
    canonical_url: url,
    url,
  };
}

test("extractTitleEntities excludes generic stop-entities but keeps brand phrases", () => {
  const entities = consensus.extractTitleEntities(
    "TEN Bangkok เปิดสาขาใหม่ Bangkok Thailand news update 2026",
  );
  assert.ok(entities.includes("ten"), `expected ten in ${JSON.stringify(entities)}`);
  assert.ok(
    entities.includes("ten bangkok"),
    `expected the TEN Bangkok phrase in ${JSON.stringify(entities)}`,
  );
  for (const generic of ["bangkok", "thailand", "news", "update", "2026"]) {
    assert.ok(!entities.includes(generic), `${generic} leaked: ${JSON.stringify(entities)}`);
  }
});

test("anchor-verified clustering: a bridge signal cannot chain unrelated articles", async () => {
  // Crafted geometry: A~B cosine 0.80, B~C cosine 0.80, but A~C only 0.28.
  // Transitive union-find would merge all three; anchor-verified grouping
  // keeps C out of A's cluster because C is not compatible with anchor A.
  const vector = (head) => {
    const values = new Array(768).fill(0);
    head.forEach((value, index) => {
      values[index] = value;
    });
    return values;
  };
  const vectors = [vector([1, 0, 0]), vector([0.8, 0.6, 0]), vector([0.28, 0.96, 0])];
  assert.ok(Math.abs(embeddings.cosineSimilarity(vectors[0], vectors[1]) - 0.8) < 1e-9);
  assert.ok(Math.abs(embeddings.cosineSimilarity(vectors[1], vectors[2]) - 0.8) < 1e-9);
  assert.ok(Math.abs(embeddings.cosineSimilarity(vectors[0], vectors[2]) - 0.28) < 1e-9);

  const signals = [
    signal({
      id: uuid(201),
      source_domain: "tech.example.com",
      source_tier: 1,
      content_hash: "hash-anchor-a",
      title: "OpenAI เปิดตัว ChatGPT รุ่นใหม่",
      summary: "OpenAI ประกาศเปิดตัว ChatGPT รุ่นใหม่สำหรับผู้ใช้ในประเทศไทย",
    }),
    signal({
      id: uuid(202),
      source_domain: "news.example.com",
      source_tier: 2,
      content_hash: "hash-anchor-b",
      title: "OpenAI และตลาดหุ้นไทยตอบรับข่าวเทคโนโลยี",
      summary: "นักลงทุนจับตา OpenAI และตลาดหุ้นไทยหลังข่าวเทคโนโลยีฉบับใหม่",
    }),
    signal({
      id: uuid(203),
      source_domain: "politics.example.com",
      source_tier: 2,
      content_hash: "hash-anchor-c",
      title: "พรรคการเมืองแถลงนโยบายเศรษฐกิจรอบใหม่",
      summary: "พรรคการเมืองแถลงนโยบายเศรษฐกิจและงบประมาณรอบใหม่ต่อสภา",
    }),
  ];
  const embedder = (texts) => texts.map((_, index) => vectors[index]);
  const result = await consensus.runConsensusClustering(signals, { now: NOW, embedder });

  assert.equal(result.clusters.length, 2, "bridge signal must not chain A and C together");
  const clusterA = result.clusters.find((cluster) => cluster.signalIds.includes(uuid(201)));
  assert.ok(clusterA.signalIds.includes(uuid(202)), "B joins anchor A directly");
  assert.ok(!clusterA.signalIds.includes(uuid(203)), "C is not compatible with anchor A");
  const clusterC = result.clusters.find((cluster) => cluster.signalIds.includes(uuid(203)));
  assert.deepEqual(clusterC.signalIds, [uuid(203)]);
});

test("title-only entities: shared brands in summaries alone do not cluster", async () => {
  const signals = [
    signal({
      id: uuid(211),
      source_domain: "alpha.example.com",
      source_tier: 2,
      content_hash: "hash-title-a",
      title: "Local bakery wins national bread award",
      summary: "Judges at the ceremony praised sourdough by OpenAI engineers who bake with ChatGPT",
    }),
    signal({
      id: uuid(212),
      source_domain: "beta.example.com",
      source_tier: 2,
      content_hash: "hash-title-b",
      title: "Harbor ferry adds late night weekend service",
      summary: "Passengers welcomed the schedule, citing OpenAI tools and ChatGPT apps for trip planning",
    }),
  ];
  // Orthogonal embeddings: only the (summary-only) shared entities could join them.
  const vectors = signals.map((_, index) => {
    const values = new Array(768).fill(0);
    values[index] = 1;
    return values;
  });
  const result = await consensus.runConsensusClustering(signals, {
    now: NOW,
    embedder: (texts) => texts.map((_, index) => vectors[index]),
  });
  assert.equal(result.clusters.length, 2, "summary mentions must not manufacture a cluster");
});

// ------------------------------------------------- emerging relevance floor

function makeFakeSearchDb({ promoted = [], emerging = [] } = {}) {
  const calls = { rpc: [], from: [], chain: [] };
  const builder = {
    select(cols) {
      calls.chain.push(["select", cols]);
      return builder;
    },
    eq(col, val) {
      calls.chain.push(["eq", col, val]);
      return builder;
    },
    order(col, opts) {
      calls.chain.push(["order", col, opts]);
      return builder;
    },
    limit(n) {
      calls.chain.push(["limit", n]);
      return builder;
    },
    then(resolve) {
      resolve({ data: emerging, error: null });
    },
  };
  return {
    calls,
    async rpc(fn, args) {
      calls.rpc.push([fn, args]);
      return { data: promoted, error: null };
    },
    from(table) {
      calls.from.push(table);
      return builder;
    },
  };
}

const relevantEmergingRow = {
  id: uuid(301),
  cluster_key: "mrt-fare-emerging",
  consensus_tier: "emerging",
  title: "Bangkok MRT fare hike sparks commuter debate",
  summary: "Bangkok MRT fare hike debate among commuters after the January announcement",
  lane: "fast",
  source_domain: "transport.example.com",
  source_tier: 2,
  canonical_url: "https://transport.example.com/mrt-fare",
  url: "https://transport.example.com/mrt-fare",
  published_at: daysAgoIso(0),
  ingested_at: daysAgoIso(0),
};

const unrelatedEmergingRow = {
  id: uuid(302),
  cluster_key: "bakery-award-emerging",
  consensus_tier: "emerging",
  title: "Local bakery wins national bread award",
  summary: "Sourdough bakers across the country celebrated the prize this weekend",
  lane: "media",
  source_domain: "food.example.com",
  source_tier: 2,
  canonical_url: "https://food.example.com/bakery-award",
  url: "https://food.example.com/bakery-award",
  published_at: daysAgoIso(0),
  ingested_at: daysAgoIso(0),
};

test("fetchEmergingSignals drops unrelated signals below the 0.08 relevance floor", async () => {
  const db = makeFakeSearchDb({ promoted: [], emerging: [unrelatedEmergingRow, relevantEmergingRow] });
  const hits = await search.fetchEmergingSignals(db, "Bangkok MRT fare hike", {
    limit: 8,
    now: NOW,
  });
  assert.deepEqual(
    hits.map((hit) => hit.id),
    [relevantEmergingRow.id],
    "the unrelated bakery signal must be filtered out",
  );
  assert.ok(hits[0].semantic_score >= 0.08);

  // Through the public search entry point the same floor applies.
  const db2 = makeFakeSearchDb({ promoted: [], emerging: [unrelatedEmergingRow, relevantEmergingRow] });
  const results = await search.searchCentralKnowledge("Bangkok MRT fare hike", {
    client: db2,
    limit: 8,
    includeEmerging: true,
    now: NOW,
  });
  assert.deepEqual(
    results.map((result) => result.id),
    [relevantEmergingRow.id],
  );
});

// ------------------------------------------------------ free chat fixtures

const supabaseState = { calls: [], rows: [] };

function fakeSupabaseBuilder() {
  const builder = {
    select(cols) {
      supabaseState.calls.push(["select", cols]);
      return builder;
    },
    in(col, vals) {
      supabaseState.calls.push(["in", col, vals]);
      return builder;
    },
    eq(col, val) {
      supabaseState.calls.push(["eq", col, val]);
      return builder;
    },
    order(col, opts) {
      supabaseState.calls.push(["order", col, opts]);
      return builder;
    },
    limit(n) {
      supabaseState.calls.push(["limit", n]);
      return builder;
    },
    then(resolve) {
      resolve({ data: supabaseState.rows, error: null });
    },
  };
  return builder;
}

const fakeSupabaseClient = {
  from(table) {
    supabaseState.calls.push(["from", table]);
    return fakeSupabaseBuilder();
  },
};

const mockState = {
  searchCalls: [],
  llmCalls: [],
  llmStreamCalls: [],
  reserveCalls: [],
  searchImpl: async () => [],
  llmImpl: async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" }),
  llmStreamImpl: async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" }),
  reserveImpl: async () => true,
};

function resetMocks() {
  mockState.searchCalls = [];
  mockState.llmCalls = [];
  mockState.llmStreamCalls = [];
  mockState.reserveCalls = [];
  mockState.searchImpl = async () => [];
  mockState.llmImpl = async () => ({
    ok: false,
    code: "provider_error",
    provider: "gemini",
    model: "x",
    message: "no key",
  });
  mockState.llmStreamImpl = async () => ({
    ok: false,
    code: "provider_error",
    provider: "gemini",
    model: "x",
    message: "no key",
  });
  mockState.reserveImpl = async () => true;
  supabaseState.calls = [];
  supabaseState.rows = [];
}

const freeChatMocks = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => fakeSupabaseClient,
  },
  "@/lib/central-rag/search": {
    searchCentralKnowledge: async (query, options) => {
      mockState.searchCalls.push([query, options]);
      return mockState.searchImpl(query, options);
    },
  },
  "@/lib/ai/adapters/server": {
    callServerLlm: async (prompt, options) => {
      mockState.llmCalls.push([prompt, options]);
      return mockState.llmImpl(prompt, options);
    },
    callServerLlmStream: async (messages, options) => {
      mockState.llmStreamCalls.push([messages, options]);
      return mockState.llmStreamImpl(messages, options);
    },
  },
  "@/lib/rail/guest-quota": {
    hashGuestIp: (ip) => `hashed:${ip}`,
    guestQuotaDay: () => "2026-12-10",
    reserveGuestQuota: async (ipHash, day, limit) => {
      mockState.reserveCalls.push([ipHash, day, limit]);
      return mockState.reserveImpl(ipHash, day, limit);
    },
  },
  "@/lib/rail/rate-limit": {
    clientIpKey: (headers) =>
      headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
  },
};

const freeChat = load("apps/web/lib/central-rag/free-chat.ts", freeChatMocks);
const chatRoute = load("apps/web/app/api/central/chat/route.ts", freeChatMocks);
const sseClient = load("apps/web/lib/chat/sse-client.ts");

function parseSseFrames(text) {
  return text
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const event = (block.match(/^event: (.+)$/m) || [])[1];
      const dataLine = (block.match(/^data: (.+)$/m) || [])[1];
      return { event, data: dataLine ? JSON.parse(dataLine) : null };
    });
}

function chatRequest(body, headers = {}) {
  return new Request("http://localhost:3000/api/central/chat", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.9",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function promotedResult(over = {}) {
  return {
    id: uuid(401),
    cluster_key: "video-ads-cluster",
    title: "Thai brands shift budgets to short video ads",
    summary: "Ecommerce brands move budgets to shoppable short video on TikTok and Reels",
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 3,
    has_tier1_authority: true,
    is_evergreen: false,
    sources: [
      {
        title: "BrandBuffet: short video budgets",
        url: "https://brandbuffet.in.th/short-video-budgets",
        source_domain: "brandbuffet.in.th",
        source_tier: 1,
        published_at: "2026-12-10T09:00:00.000Z",
      },
      {
        title: "TechSauce: video ads grow",
        url: "https://techsauce.co/video-ads-grow",
        source_domain: "techsauce.co",
        source_tier: 2,
        published_at: "2026-12-10T08:00:00.000Z",
      },
    ],
    published_at: "2026-12-10T09:00:00.000Z",
    semantic_score: 0.9,
    freshness_weight: 1,
    final_score: 0.9,
    kind: "promoted",
    label: "Verified Market Consensus",
    is_emerging: false,
    ...over,
  };
}

// -------------------------------------------------------- consensus receipt

test("buildConsensusReceipt keeps only verified HTTPS sources and tiers honestly", () => {
  const receipt = freeChat.buildConsensusReceipt(
    [
      promotedResult({
        sources: [
          { title: "A", url: "https://example.com/a", source_domain: "example.com", source_tier: 1, published_at: null },
          { title: "B insecure", url: "http://example.com/b", source_domain: "example.com", source_tier: 2, published_at: null },
          { title: "A duplicate", url: "https://example.com/a", source_domain: "example.com", source_tier: 1, published_at: null },
          { title: "Broken", url: "not a url", source_domain: "", source_tier: 3, published_at: null },
        ],
      }),
      promotedResult({
        id: uuid(402),
        confidence_tier: "emerging",
        kind: "emerging",
        is_emerging: true,
        sources: [{ title: "C", url: "https://example.org/c" }],
      }),
    ],
    "th",
  );
  assert.equal(receipt.confidenceTier, "high_consensus");
  assert.equal(receipt.verifiedSourceCount, 2, "duplicate and http(s)-less sources do not count");
  assert.deepEqual(
    receipt.sources.map((source) => source.url),
    ["https://example.com/a", "https://example.org/c"],
  );
  for (const source of receipt.sources) assert.match(source.url, /^https:\/\//);
  assert.ok(receipt.label.length > 0);

  const corroborated = freeChat.buildConsensusReceipt(
    [promotedResult({ confidence_tier: "corroborated" })],
    "en",
  );
  assert.equal(corroborated.confidenceTier, "corroborated");

  const emergingOnly = freeChat.buildConsensusReceipt(
    [promotedResult({ confidence_tier: "emerging", kind: "emerging", is_emerging: true })],
    "en",
  );
  assert.equal(emergingOnly.confidenceTier, "emerging");

  const httpOnly = freeChat.buildConsensusReceipt(
    [
      promotedResult({
        sources: [{ title: "Insecure", url: "http://example.com/only", source_domain: "example.com", source_tier: 1, published_at: null }],
      }),
    ],
    "th",
  );
  assert.equal(httpOnly.confidenceTier, "no_data");
  assert.equal(httpOnly.verifiedSourceCount, 0);
  assert.deepEqual(httpOnly.sources, []);
});

// ------------------------------------------------------------- chat handler

test("free chat answers from verified evidence with receipt and calendar hints", async () => {
  resetMocks();
  mockState.searchImpl = async () => [promotedResult()];
  mockState.llmImpl = async () => ({ ok: true, text: "แบรนด์กำลังย้ายงบไปวิดีโอสั้น", provider: "gemini", model: "x" });

  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เทรนด์วิดีโอสั้นวันนี้", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.reply, "แบรนด์กำลังย้ายงบไปวิดีโอสั้น");
  assert.equal(body.provider, "gemini", "successful LLM calls surface provider metadata");
  assert.equal(body.model, "x", "successful LLM calls surface the server-reported model");
  assert.equal(body.receipt.confidenceTier, "high_consensus");
  assert.equal(body.receipt.verifiedSourceCount, 2);
  for (const source of body.receipt.sources) assert.match(source.url, /^https:\/\//);
  assert.match(body.signInHandoffUrl, /^\/login\?from=free-chat&prompt=/);
  assert.equal(typeof body.latencyMs, "number");

  // Search was called with the documented grounding options.
  assert.deepEqual(mockState.searchCalls, [["เทรนด์วิดีโอสั้นวันนี้", { limit: 6, includeEmerging: true }]]);
  // The LLM prompt is grounded in the verified evidence only.
  assert.equal(mockState.llmCalls.length, 1);
  assert.ok(!mockState.llmCalls[0][0].includes("https://"), "LLM prompt must contain no URL");
  assert.match(mockState.llmCalls[0][0], /\[1\][^\n]*Thai brands shift budgets to short video ads/);
  assert.ok(mockState.llmCalls[0][0].includes("(brandbuffet.in.th)"), "prompt prints publisher domain only");
  assert.ok(!mockState.llmCalls[0][0].includes("[high_consensus]"), "prompt must contain no evidence label");
  // Plain-text chat: no forced JSON mode, low reasoning effort, 25s budget.
  assert.equal(mockState.llmCalls[0][1].responseMimeType, null);
  assert.equal(mockState.llmCalls[0][1].reasoningEffort, "low");
  assert.equal(mockState.llmCalls[0][1].timeoutMs, 25_000);

  // Default quota: 20/day, hashed IP, fixed quota day from the mock.
  assert.deepEqual(mockState.reserveCalls, [["hashed:203.0.113.9", "2026-12-10", 20]]);

  // Upcoming Thai marketing calendar hint: Saturday 2026-12-12 is Double Day.
  assert.ok(
    body.calendarHints.some((hint) => hint.date === "2026-12-12" && hint.kind === "double_day"),
    `expected a 12.12 double-day hint, got ${JSON.stringify(body.calendarHints)}`,
  );
});

test("free chat falls back to a deterministic grounded summary when the LLM fails", async () => {
  resetMocks();
  mockState.searchImpl = async () => [promotedResult()];
  mockState.llmImpl = async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "down" });

  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "แบรนด์ไทยทำวิดีโอสั้นอย่างไร?", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(body.reply, /Thai brands shift budgets to short video ads/);
  assert.match(body.reply, /shoppable short video/);
  assert.ok(!/http:\/\//.test(body.reply), "fallback reply must not fabricate insecure links");
  assert.equal(body.receipt.confidenceTier, "high_consensus");
});

test("grounded fallback deduplicates by primary verified URL preferring non-digest and cleans digest prefixes", () => {
  const sharedUrl = "https://example.com/shared-story";
  const digest = promotedResult({
    id: uuid(601),
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary: "- Digest copy title: digest copy should yield to the real result",
    sources: [
      {
        title: "Example: shared story",
        url: sharedUrl,
        source_domain: "example.com",
        source_tier: 1,
        published_at: "2026-12-11T08:00:00.000Z",
      },
    ],
  });
  const real = promotedResult({
    id: uuid(602),
    cluster_key: "shared-story-cluster",
    title: "Real shared story title",
    summary: "Real non-digest summary about the shared story",
    sources: [
      {
        title: "Example: shared story",
        url: sharedUrl,
        source_domain: "example.com",
        source_tier: 1,
        published_at: "2026-12-11T08:00:00.000Z",
      },
    ],
  });
  const results = [digest, real];
  const receipt = freeChat.buildConsensusReceipt(results, "th");
  assert.equal(receipt.verifiedSourceCount, 1);
  const reply = freeChat.buildGroundedFallbackReply({
    lang: "th",
    results,
    receipt,
    calendarHints: [],
  });
  assert.ok(!reply.includes("Weekly Industry Digest"), reply);
  assert.ok(!reply.includes("digest copy should yield"), reply);
  assert.match(reply, /Real shared story title/);
  assert.match(reply, /Real non-digest summary/);
  assert.equal(
    reply.split(sharedUrl).length - 1,
    0,
    "free-chat fallback bullets carry no raw URLs at all",
  );

  // Digest-only: the nested digest prefix is cleaned off the first item.
  const digestOnlyUrl = "https://example.com/digest-only-story";
  const digestOnly = promotedResult({
    id: uuid(603),
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary: "- Alpha market story: alpha summary - Beta market story: beta summary",
    sources: [
      {
        title: "Example: alpha story",
        url: digestOnlyUrl,
        source_domain: "example.com",
        source_tier: 1,
        published_at: "2026-12-11T08:00:00.000Z",
      },
    ],
  });
  const digestReceipt = freeChat.buildConsensusReceipt([digestOnly], "th");
  const digestReply = freeChat.buildGroundedFallbackReply({
    lang: "th",
    results: [digestOnly],
    receipt: digestReceipt,
    calendarHints: [],
  });
  assert.ok(!digestReply.includes("Weekly Industry Digest"), digestReply);
  assert.ok(!digestReply.includes("- Weekly"), digestReply);
  assert.match(digestReply, /^- Alpha market story: alpha summary/m);
  assert.match(digestReply, /Beta market story: beta summary/);

  // Nested prefix inside a non-digest summary: `- Weekly Industry Digest — …: - `
  // after the title colon must not leave a stray `: - ` behind.
  const nested = promotedResult({
    id: uuid(604),
    cluster_key: "nested-prefix-cluster",
    title: "Nested prefix story",
    summary: "- Weekly Industry Digest — media (2026-W50): - Nested item detail",
    sources: [
      {
        title: "Example: nested story",
        url: "https://example.com/nested-prefix-story",
        source_domain: "example.com",
        source_tier: 1,
        published_at: "2026-12-11T08:00:00.000Z",
      },
    ],
  });
  const nestedReceipt = freeChat.buildConsensusReceipt([nested], "th");
  const nestedReply = freeChat.buildGroundedFallbackReply({
    lang: "th",
    results: [nested],
    receipt: nestedReceipt,
    calendarHints: [],
  });
  assert.ok(!nestedReply.includes("Weekly Industry Digest"), nestedReply);
  assert.ok(!nestedReply.includes(": - "), nestedReply);
  assert.match(nestedReply, /- Nested prefix story: Nested item detail/);
});

test("free chat abstains honestly when no verified data exists", async () => {
  resetMocks();
  mockState.searchImpl = async () => [];
  let res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เรื่องที่ไม่มีข้อมูลเลย xyz", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.receipt.confidenceTier, "no_data");
  assert.equal(body.receipt.verifiedSourceCount, 0);
  assert.deepEqual(body.receipt.sources, []);
  assert.match(body.reply, /ไม่มีข้อมูลที่ยืนยันได้/);
  assert.ok(!/https?:\/\//.test(body.reply), "abstention must not invent links");
  assert.equal(mockState.llmCalls.length, 0, "LLM must not be called without evidence");

  // Promoted hits without any HTTPS source abstain too.
  resetMocks();
  mockState.searchImpl = async () => [
    promotedResult({
      sources: [{ title: "Insecure", url: "http://example.com/x", source_domain: "example.com", source_tier: 1, published_at: null }],
    }),
  ];
  res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "ถามเรื่องวิดีโอสั้น", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  body = await res.json();
  assert.equal(body.receipt.confidenceTier, "no_data");
  assert.equal(mockState.llmCalls.length, 0);
});

// ------------------------------------------- broad overview starter fallback

test("isBroadOverviewQuery detects broad Thai/English overview prompts only", () => {
  const broad = [
    "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?",
    "วันนี้มีอะไรน่าสนใจในตลาดบ้าง?",
    "ผู้บริโภคไทยสนใจเรื่องอะไรในสัปดาห์นี้?",
    "ภาพรวมตลาดไทยเป็นอย่างไร?",
    "ช่วงเทศกาลและวันสำคัญไหนที่น่าทำแคมเปญเดือนนี้?",
    "What's trending in Thai marketing?",
    "What are the market trends this week?",
    "Show me this week's highlights",
    "today's trends in Thailand",
  ];
  for (const query of broad) {
    assert.equal(freeChat.isBroadOverviewQuery(query), true, `expected broad: ${query}`);
  }

  const narrow = [
    "ราคาทุเรียนบนดาวอังคาร",
    "เรื่องที่ไม่มีข้อมูลเลย xyz",
    "แบรนด์ไทยกำลังทำโฆษณาวิดีโอสั้นอย่างไร?",
    "เทรนด์วิดีโอสั้นวันนี้คืออะไร",
    "",
    "   ",
  ];
  for (const query of narrow) {
    assert.equal(freeChat.isBroadOverviewQuery(query), false, `expected narrow: ${query}`);
  }
  assert.equal(freeChat.isBroadOverviewQuery(undefined), false);
  assert.equal(freeChat.isBroadOverviewQuery(null), false);
});

test("broad overview query falls back to freshest verified chunks when search returns 0 hits", async () => {
  resetMocks();
  mockState.searchImpl = async () => [];
  const fallbackCalls = [];
  const fallbackReader = async (limit) => {
    fallbackCalls.push(limit);
    return [
      promotedResult(),
      promotedResult({
        id: uuid(402),
        confidence_tier: "corroborated",
        title: "Thai consumers shift to everyday value bundles",
        summary: "Shoppers in Thailand favour value bundles and short video discovery this week",
        sources: [
          {
            title: "Example: value bundles",
            url: "https://example.com/value-bundles",
            source_domain: "example.com",
            source_tier: 2,
            published_at: "2026-12-11T08:00:00.000Z",
          },
        ],
      }),
    ];
  };

  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?", lang: "th" }),
    { nowFn: () => CHAT_NOW, fetchBroadOverviewFallbackFn: fallbackReader },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.deepEqual(fallbackCalls, [5], "fallback reader is asked for up to 5 freshest chunks");
  assert.equal(body.receipt.confidenceTier, "high_consensus");
  assert.equal(body.receipt.verifiedSourceCount, 3);
  for (const source of body.receipt.sources) assert.match(source.url, /^https:\/\//);
  assert.match(body.reply, /Thai brands shift budgets to short video ads/);
  assert.equal(mockState.llmCalls.length, 1, "fallback answer stays grounded through the LLM path");
  assert.ok(!mockState.llmCalls[0][0].includes("https://"), "LLM prompt must contain no URL");
  assert.match(mockState.llmCalls[0][0], /\[1\]/);
});

test("default broad fallback reader queries central_knowledge_chunks for freshest verified tiers", async () => {
  resetMocks();
  supabaseState.rows = [
    {
      id: uuid(501),
      cluster_key: "fresh-overview-1",
      title: "Fresh verified overview chunk",
      summary: "A corroborated overview of Thai marketing this week",
      lane: "media",
      confidence_tier: "high_consensus",
      source_count: 2,
      has_tier1_authority: true,
      is_evergreen: false,
      sources: [
        {
          title: "Example: fresh overview",
          url: "https://example.com/fresh-overview",
          source_domain: "example.com",
          source_tier: 1,
          published_at: "2026-12-11T08:00:00.000Z",
        },
      ],
      published_at: "2026-12-11T08:00:00.000Z",
      updated_at: "2026-12-11T09:00:00.000Z",
    },
  ];

  const rows = await freeChat.fetchBroadOverviewFallback();
  assert.deepEqual(supabaseState.calls[0], ["from", "central_knowledge_chunks"]);
  assert.ok(
    supabaseState.calls.some(
      (call) =>
        call[0] === "in" &&
        call[1] === "confidence_tier" &&
        JSON.stringify(call[2]) === JSON.stringify(["high_consensus", "corroborated"]),
    ),
    `expected confidence_tier IN filter, got ${JSON.stringify(supabaseState.calls)}`,
  );
  assert.ok(
    supabaseState.calls.some(
      (call) => call[0] === "order" && call[1] === "updated_at" && call[2]?.ascending === false,
    ),
    "expected order by updated_at desc",
  );
  assert.ok(supabaseState.calls.some((call) => call[0] === "limit" && call[1] === 5));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Fresh verified overview chunk");
  assert.equal(rows[0].confidence_tier, "high_consensus");
  assert.equal(rows[0].kind, "promoted");

  // Through the handler, the default (Supabase admin) reader produces a verified receipt.
  resetMocks();
  supabaseState.rows = [
    {
      id: uuid(502),
      cluster_key: "fresh-overview-2",
      title: "Default reader overview",
      summary: "Fresh verified summary for broad overview questions",
      lane: "media",
      confidence_tier: "corroborated",
      source_count: 1,
      has_tier1_authority: false,
      is_evergreen: false,
      sources: [
        {
          title: "Example: default reader",
          url: "https://example.com/default-reader-overview",
          source_domain: "example.com",
          source_tier: 2,
          published_at: "2026-12-11T08:00:00.000Z",
        },
      ],
      published_at: "2026-12-11T08:00:00.000Z",
      updated_at: "2026-12-11T09:00:00.000Z",
    },
  ];
  mockState.searchImpl = async () => [];
  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "ภาพรวมตลาดสัปดาห์นี้เป็นอย่างไร?", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.receipt.confidenceTier, "corroborated");
  assert.equal(body.receipt.verifiedSourceCount, 1);
  assert.match(body.reply, /Default reader overview/);
});

test("unrelated query still abstains with no_data and never calls the broad fallback", async () => {
  resetMocks();
  mockState.searchImpl = async () => [];
  const fallbackCalls = [];
  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "ราคาทุเรียนบนดาวอังคาร", lang: "th" }),
    {
      nowFn: () => CHAT_NOW,
      fetchBroadOverviewFallbackFn: async (limit) => {
        fallbackCalls.push(limit);
        return [promotedResult()];
      },
    },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.receipt.confidenceTier, "no_data");
  assert.equal(body.receipt.verifiedSourceCount, 0);
  assert.deepEqual(body.receipt.sources, []);
  assert.match(body.reply, /ไม่มีข้อมูลที่ยืนยันได้/);
  assert.deepEqual(fallbackCalls, [], "unrelated queries must not trigger the broad fallback");
  assert.equal(mockState.llmCalls.length, 0, "LLM must not be called without evidence");
});

// --------------------------------------------------------------- quota gate

test("quota gate returns 429 without searching, honoring FREE_CHAT_DAILY_LIMIT", async () => {
  resetMocks();
  mockState.reserveImpl = async () => false;
  const saved = process.env.FREE_CHAT_DAILY_LIMIT;
  process.env.FREE_CHAT_DAILY_LIMIT = "7";
  try {
    const res = await chatRoute.POST(chatRequest({ message: "เทรนด์วันนี้", lang: "th" }));
    assert.equal(res.status, 429);
    const body = await res.json();
    assert.deepEqual(body, {
      ok: false,
      code: "quota_exceeded",
      signInUrl: "/login?from=free-chat",
    });
    assert.deepEqual(mockState.reserveCalls, [["hashed:203.0.113.9", "2026-12-10", 7]]);
    assert.equal(mockState.searchCalls.length, 0, "quota must be reserved before any search");
    assert.equal(mockState.llmCalls.length, 0);
  } finally {
    if (saved === undefined) delete process.env.FREE_CHAT_DAILY_LIMIT;
    else process.env.FREE_CHAT_DAILY_LIMIT = saved;
  }
});

test("free chat validation rejects bad payloads without burning quota", async () => {
  resetMocks();
  const cases = [
    { message: "   " },
    { message: "x".repeat(1001) },
    { message: "ok", history: Array.from({ length: 9 }, () => ({ role: "user", content: "hi" })) },
    { message: "ok", history: [{ role: "system", content: "hi" }] },
    { message: "ok", lang: "fr" },
    {},
  ];
  for (const payload of cases) {
    const res = await freeChat.handleFreeChatRequest(chatRequest(payload));
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(payload).slice(0, 60)}`);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.code, "invalid_request");
  }

  const badJson = await freeChat.handleFreeChatRequest(chatRequest("not-json{"));
  assert.equal(badJson.status, 400);

  assert.equal(mockState.reserveCalls.length, 0, "invalid requests must not consume quota");
  assert.equal(mockState.searchCalls.length, 0);
});

// --------------------------------------------------------- proxy & UI wiring

test("proxy exempts the central public routes and /chat from login redirects", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/proxy.ts"), "utf8");
  for (const pathName of [
    "/api/cron/central-ingest",
    "/api/cron/central-consensus",
    "/api/central/search",
    "/api/central/chat",
    "/chat",
  ]) {
    assert.ok(src.includes(`"${pathName}"`), `proxy must list ${pathName}`);
  }
  assert.match(src, /CENTRAL_PUBLIC_PATHS[\s\S]*\["\/api\/central\/chat", "POST"\]/);
  assert.match(src, /matcher:[\s\S]*"\/chat"/);
});

test("chat UI uses shadcn primitives, safe external links, and the quota sign-in handoff", () => {
  const view = fs.readFileSync(
    path.join(ROOT, "apps/web/components/central/free-chat-view.tsx"),
    "utf8",
  );
  const page = fs.readFileSync(path.join(ROOT, "apps/web/app/chat/page.tsx"), "utf8");

  for (const primitive of ["Button", "Badge", "Card", "Textarea", "Alert", "Skeleton"]) {
    assert.ok(view.includes(primitive), `view must use the ${primitive} primitive`);
  }
  assert.ok(view.includes('target="_blank"'), "source links must open in a new tab");
  assert.ok(view.includes('rel="noopener noreferrer"'), "source links must be noopener+noreferrer");
  assert.ok(view.includes("/login?from=free-chat"), "header sign-in link must carry from=free-chat");
  assert.ok(view.includes("&prompt="), "quota CTA must carry the pending prompt");
  assert.ok(view.includes("<h1"), "page must have an h1");
  assert.ok(view.includes("<h2"), "page must have an h2 after the h1");
  assert.ok(view.includes("<h3"), "source lists must be h3 under the conversation h2");

  const buttons = [...view.matchAll(/<Button\b[^>]*>/g)].map((match) => match[0]);
  assert.ok(buttons.length >= 4, "expected chip, send/stop, and alert buttons");
  for (const buttonTag of buttons) {
    assert.ok(/\btype="/.test(buttonTag), `Button without explicit type: ${buttonTag}`);
  }

  for (const chip of [
    "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?",
    "แบรนด์ไทยกำลังทำโฆษณาวิดีโอสั้นอย่างไร?",
    "ผู้บริโภคไทยสนใจเรื่องอะไรในสัปดาห์นี้?",
    "ช่วงเทศกาลและวันสำคัญไหนที่น่าทำแคมเปญเดือนนี้?",
  ]) {
    assert.ok(view.includes(chip), `starter chip missing: ${chip}`);
  }

  assert.ok(!view.includes("!important"), "no !important in the chat view");
  assert.ok(!/z-\[|zIndex|style=\{\{/.test(view), "no hardcoded z-index or inline layout styles");
  assert.ok(page.includes("FreeChatView"), "chat page renders the free chat view");

  // Workspace handoff CTA: assistant turns carry the prompt that produced them.
  assert.ok(view.includes("sourcePrompt?: string"), "ChatTurn must store sourcePrompt");
  assert.ok(view.includes("sourcePrompt: trimmed"), "assistant turns must record their source prompt");
  assert.ok(
    view.includes(
      "/live/chat?handoffPrompt=${encodeURIComponent(turn.sourcePrompt)}",
    ),
    "handoff CTA must link to /live/chat with the source prompt as handoffPrompt",
  );
  assert.ok(
    !view.includes("/live/knowledge?handoffPrompt="),
    "handoff CTA must no longer point at /live/knowledge",
  );
  // Receipt tier label: the Badge shows the short tier, so the label beside
  // it must strip the leading duplicate short tier prefix + separator while
  // keeping the remaining explanation and the verified source count.
  assert.ok(view.includes("receiptLabelWithoutDuplicateTierPrefix"));
  assert.ok(view.includes("const shortLabel = SHORT_TIER_LABELS[tier];"));
  assert.ok(view.includes("trimmed.startsWith(shortLabel)"));
  assert.ok(view.includes("ฉันทามติสูง — "));
  assert.ok(
    view.includes("receiptLabelWithoutDuplicateTierPrefix("),
    "receipt label beside the tier Badge must use the dedup helper",
  );
  assert.ok(view.includes("turn.receipt.verifiedSourceCount"));
  assert.ok(view.includes("แหล่งที่ตรวจสอบได้"));
  assert.ok(view.includes('buttonVariants({ variant: "outline", size: "sm" })'));
  assert.ok(view.includes("ต่อยอดใน Workspace ด้วยคำถามนี้"));
});

test("rail chat hides the floating launcher on the full-screen /chat page", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/components/rail/rail-chat.tsx"), "utf8");

  assert.ok(src.includes('pathname === "/chat"'), "RailChat must check for the exact /chat path");
  assert.ok(
    src.includes('pathname?.startsWith("/chat/")'),
    "RailChat must check for nested /chat/ paths",
  );
  assert.match(
    src,
    /pathname === "\/chat"[\s\S]*?pathname\?\.startsWith\("\/chat\/"\)[\s\S]*?return null;/,
    "/chat checks must guard an early return null so no floating launcher renders",
  );

  // The guard must sit after the last hook so hooks run unconditionally on
  // every render (React rules of hooks).
  const guardIndex = src.indexOf('pathname === "/chat"');
  const lastHookIndex = src.lastIndexOf("const onSubmit = useCallback");
  assert.ok(lastHookIndex > -1, "expected the onSubmit hook in RailChat");
  assert.ok(
    guardIndex > lastHookIndex,
    "all hooks must be called before the /chat early return",
  );
});

// ------------------------------------------------------------- SSE streaming

test("central chat route declares maxDuration 60 for the 45s LLM budget", () => {
  const route = fs.readFileSync(path.join(ROOT, "apps/web/app/api/central/chat/route.ts"), "utf8");
  assert.match(route, /export const maxDuration = 60;/);
});

test("free chat SSE streams meta, delta, then done with the exact JSON payload", async () => {
  resetMocks();
  mockState.searchImpl = async () => [promotedResult()];
  mockState.llmStreamImpl = async (_messages, options) => {
    options.onDelta?.("แบรนด์ย้ายงบ");
    options.onDelta?.("ไปวิดีโอสั้น");
    return { ok: true, text: "แบรนด์ย้ายงบไปวิดีโอสั้น", provider: "sensenova", model: "x" };
  };

  const request = chatRequest(
    { message: "เทรนด์วิดีโอสั้นวันนี้", lang: "th" },
    { Accept: "text/event-stream" },
  );
  const res = await freeChat.handleFreeChatRequest(request, { nowFn: () => CHAT_NOW });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "no-store");

  const text = await res.text();
  const frames = parseSseFrames(text);
  assert.ok(text.indexOf("event: meta") < text.indexOf("event: delta"), "meta precedes deltas");
  assert.ok(text.indexOf("event: delta") < text.indexOf("event: done"), "deltas precede done");
  assert.equal(frames[0].event, "meta");
  assert.equal(frames[0].data.receipt.confidenceTier, "high_consensus");
  assert.equal(frames[0].data.receipt.verifiedSourceCount, 2);
  assert.ok(Array.isArray(frames[0].data.calendarHints));
  assert.match(frames[0].data.signInHandoffUrl, /^\/login\?from=free-chat&prompt=/);

  const deltas = frames.filter((frame) => frame.event === "delta").map((frame) => frame.data.text);
  assert.deepEqual(deltas, ["แบรนด์ย้ายงบ", "ไปวิดีโอสั้น"]);

  const done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.deepEqual(Object.keys(done.data).sort(), [
    "calendarHints",
    "latencyMs",
    "model",
    "ok",
    "provider",
    "receipt",
    "reply",
    "signInHandoffUrl",
  ]);
  assert.equal(done.data.provider, "sensenova");
  assert.equal(done.data.model, "x");
  assert.equal(done.data.reply, "แบรนด์ย้ายงบไปวิดีโอสั้น");
  assert.equal(done.data.receipt.confidenceTier, "high_consensus");

  // The shared client parser reads the same frames back.
  const clientFrames = sseClient.parseChatSseText(text);
  assert.deepEqual(
    clientFrames.map((frame) => frame.event),
    frames.map((frame) => frame.event),
  );
  assert.equal(clientFrames[1].text, "แบรนด์ย้ายงบ");

  // Streaming model call: injectable stream fn, low effort, 25s, request signal.
  assert.equal(mockState.llmStreamCalls.length, 1);
  assert.equal(mockState.llmCalls.length, 0, "SSE path must not use the non-streaming call");
  const [messages, options] = mockState.llmStreamCalls[0];
  assert.ok(Array.isArray(messages), "callServerLlmStream takes chat messages");
  assert.ok(!messages[0].content.includes("https://"), "LLM prompt must contain no URL");
  assert.match(messages[0].content, /\[1\][^\n]*Thai brands shift budgets/);
  assert.equal(options.reasoningEffort, "low");
  assert.equal(options.timeoutMs, 25_000);
  assert.equal(options.signal, request.signal);
});

test("free chat SSE falls back to the deterministic grounded reply when streaming fails or throws", async () => {
  resetMocks();
  mockState.searchImpl = async () => [promotedResult()];
  mockState.llmStreamImpl = async () => ({
    ok: false,
    code: "provider_error",
    provider: "sensenova",
    model: "x",
    message: "down",
  });

  const request = chatRequest(
    { message: "แบรนด์ไทยทำวิดีโอสั้นอย่างไร?", lang: "th" },
    { Accept: "text/event-stream" },
  );
  let res = await freeChat.handleFreeChatRequest(request, { nowFn: () => CHAT_NOW });
  assert.equal(res.status, 200);
  let frames = parseSseFrames(await res.text());
  let done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.match(done.data.reply, /Thai brands shift budgets to short video ads/);
  assert.match(done.data.reply, /shoppable short video/);
  assert.ok(!("model" in done.data), "deterministic fallback carries no LLM model metadata");
  assert.ok(!("provider" in done.data), "deterministic fallback carries no LLM provider metadata");
  const fallbackDeltas = frames
    .filter((frame) => frame.event === "delta")
    .map((frame) => frame.data.text)
    .join("");
  assert.equal(fallbackDeltas, done.data.reply, "fallback reply is emitted as a delta");

  // Throwing stream implementation falls back the same way.
  mockState.llmStreamImpl = async () => {
    throw new Error("stream exploded");
  };
  res = await freeChat.handleFreeChatRequest(
    chatRequest(
      { message: "แบรนด์ไทยทำวิดีโอสั้นอย่างไร?", lang: "th" },
      { Accept: "text/event-stream" },
    ),
    { nowFn: () => CHAT_NOW },
  );
  frames = parseSseFrames(await res.text());
  done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.match(done.data.reply, /Thai brands shift budgets to short video ads/);
});

test("free chat SSE with no evidence abstains in done and never calls the streaming model", async () => {
  resetMocks();
  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เรื่องที่ไม่มีข้อมูลเลย xyz", lang: "th" }, { Accept: "text/event-stream" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  const frames = parseSseFrames(await res.text());
  assert.equal(frames[0].event, "meta");
  assert.equal(frames[0].data.receipt.confidenceTier, "no_data");
  const done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.equal(done.data.receipt.confidenceTier, "no_data");
  assert.match(done.data.reply, /ไม่มีข้อมูลที่ยืนยันได้/);
  assert.equal(mockState.llmStreamCalls.length, 0);
  assert.equal(mockState.llmCalls.length, 0);
});

test("free chat keeps the exact JSON response when Accept is not text/event-stream", async () => {
  resetMocks();
  mockState.searchImpl = async () => [promotedResult()];
  mockState.llmImpl = async () => ({ ok: true, text: "plain json reply", provider: "gemini", model: "x" });

  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เทรนด์วิดีโอสั้นวันนี้", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), [
    "calendarHints",
    "latencyMs",
    "model",
    "ok",
    "provider",
    "receipt",
    "reply",
    "signInHandoffUrl",
  ]);
  assert.equal(body.provider, "gemini");
  assert.equal(body.model, "x");
  assert.equal(body.reply, "plain json reply");
  assert.equal(mockState.llmCalls.length, 1);
  assert.equal(mockState.llmStreamCalls.length, 0, "JSON path must not call the streaming model");
});

test("free chat SSE pre-stream failures stay plain JSON (429 quota and 400 validation)", async () => {
  resetMocks();
  mockState.reserveImpl = async () => false;
  const quotaRes = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "เทรนด์วันนี้", lang: "th" }, { Accept: "text/event-stream" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(quotaRes.status, 429);
  assert.match(quotaRes.headers.get("content-type") ?? "", /application\/json/);
  const quotaText = await quotaRes.text();
  assert.ok(!quotaText.includes("event:"), "quota failure must not open an SSE stream");
  assert.equal(JSON.parse(quotaText).code, "quota_exceeded");
  assert.equal(mockState.searchCalls.length, 0);

  resetMocks();
  const badRes = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "   " }, { Accept: "text/event-stream" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(badRes.status, 400);
  const badBody = await badRes.json();
  assert.equal(badBody.ok, false);
  assert.equal(badBody.code, "invalid_request");
  assert.equal(mockState.reserveCalls.length, 0);
});

test("free chat LLM prompt dedupes by primary verified URL and caps evidence and history", async () => {
  resetMocks();
  const sharedUrl = "https://example.com/shared-evidence";
  const digest = promotedResult({
    id: uuid(611),
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary: "Digest copy that should yield to the real result",
    sources: [{ title: "Example: shared", url: sharedUrl, source_domain: "example.com", source_tier: 1, published_at: null }],
  });
  const real = promotedResult({
    id: uuid(612),
    cluster_key: "shared-evidence-cluster",
    title: "R".repeat(200),
    summary: "S".repeat(300),
    sources: [{ title: "Example: shared", url: sharedUrl, source_domain: "example.com", source_tier: 1, published_at: null }],
  });
  const unique = (n) =>
    promotedResult({
      id: uuid(620 + n),
      cluster_key: `unique-evidence-${n}`,
      title: `UniqueTitle${n} evidence`,
      summary: `Unique summary ${n} about short video budgets`,
      sources: [
        {
          title: `Example: unique ${n}`,
          url: `https://example.com/unique-${n}`,
          source_domain: "example.com",
          source_tier: 2,
          published_at: null,
        },
      ],
    });
  mockState.searchImpl = async () => [digest, real, unique(1), unique(2), unique(3), unique(4)];
  mockState.llmImpl = async () => ({ ok: true, text: "ok", provider: "gemini", model: "x" });

  const history = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `turn${index}-` + "h".repeat(400),
  }));
  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "ถามเรื่องวิดีโอสั้น", history, lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  assert.equal(mockState.llmCalls.length, 1);
  const prompt = mockState.llmCalls[0][0];

  // Dedupe by primary verified URL preferring the non-digest result, cap 4.
  assert.ok(!prompt.includes("Weekly Industry Digest"), prompt);
  assert.equal(prompt.split(sharedUrl).length - 1, 0, "prompt must contain no URL at all");
  assert.ok(!prompt.includes("https://"), prompt);
  const evidenceLines = prompt.split("\n").filter((line) => /^- \[.*\] /.test(line));
  assert.equal(evidenceLines.length, 4, "Central evidence capped at 4 items");
  assert.match(evidenceLines[0], /^- \[1\] /);
  assert.match(evidenceLines[1], /^- \[2\] /);
  assert.ok(prompt.includes("UniqueTitle1"));
  assert.ok(prompt.includes("UniqueTitle3"));
  assert.ok(!prompt.includes("UniqueTitle4"), "fifth deduped evidence item is capped out");

  // Title <= 120 chars, summary <= 220 chars (plus the ellipsis marker).
  assert.ok(!prompt.includes("R".repeat(121)), "title must be truncated at 120 chars");
  assert.ok(prompt.includes("R".repeat(120)));
  assert.ok(!prompt.includes("S".repeat(221)), "summary must be truncated at 220 chars");
  assert.ok(prompt.includes("S".repeat(220)));

  // History capped at the last 4 turns, each <= 300 chars.
  assert.ok(!prompt.includes("turn0-"), "oldest history turns are dropped");
  assert.ok(!prompt.includes("turn3-"), "only the last 4 history turns reach the prompt");
  assert.ok(prompt.includes("turn7-"));
  assert.ok(!prompt.includes("h".repeat(301)), "history turns truncated at 300 chars");
});
