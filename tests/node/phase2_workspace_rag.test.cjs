// Phase 1.4 abstention fix + Phase 2 private workspace RAG, fusion router,
// semantic persona matching, Thai register normalization, and the guest
// free-chat -> onboarding persona handoff. Fully offline: a fake Supabase
// client backs the workspace store and the search RPC, Central search and
// the LLM are injected fakes, and every source of truth is a real module
// loaded through the TypeScript transpiler.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const zlib = require("node:zlib");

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

const WS_A = "11111111-1111-4111-8111-111111111111";
const WS_B = "22222222-2222-4222-8222-222222222222";

function parseVector(value) {
  if (Array.isArray(value)) return value;
  return (String(value ?? "").match(/[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
}

function cosine(a, b) {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// -------------------------------------------------------- fake Supabase

function makeFakeDb() {
  const state = { rows: [], rpcCalls: [], insertCalls: [] };
  function listBuilder() {
    const filters = [];
    let limitN = null;
    const builder = {
      select() {
        return builder;
      },
      eq(col, val) {
        filters.push([col, val]);
        return builder;
      },
      order() {
        return builder;
      },
      limit(n) {
        limitN = n;
        return builder;
      },
      then(resolve) {
        let rows = state.rows.filter((row) => filters.every(([col, val]) => row[col] === val));
        if (limitN !== null) rows = rows.slice(0, limitN);
        resolve({ data: rows.map((row) => ({ ...row })), error: null });
      },
    };
    return builder;
  }
  const db = {
    from(table) {
      assert.equal(table, "workspace_knowledge_chunks");
      return {
        select() {
          return listBuilder();
        },
        insert(rows) {
          state.insertCalls.push(rows);
          return {
            select() {
              const inserted = rows.map((row, index) => ({
                ...row,
                id: `00000000-0000-4000-8000-${String(state.rows.length + index + 1).padStart(12, "0")}`,
                created_at: row.metadata?.ingestedAt ?? "2026-12-10T00:00:00.000Z",
              }));
              state.rows.push(...inserted);
              return Promise.resolve({
                data: inserted.map(({ embedding, ...rest }) => rest),
                error: null,
              });
            },
          };
        },
      };
    },
    async rpc(fn, args) {
      state.rpcCalls.push([fn, args]);
      assert.equal(fn, "search_workspace_knowledge");
      const queryVector = parseVector(args.p_embedding);
      const query = String(args.p_query ?? "").toLowerCase();
      const queryTokens = new Set(query.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
      const scored = state.rows
        .filter((row) => row.workspace_id === args.p_workspace_id)
        .map((row) => {
          const vectorScore = Math.max(0, cosine(parseVector(row.embedding), queryVector));
          const docTokens = new Set(`${row.source_name} ${row.content}`.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
          const overlap =
            queryTokens.size === 0
              ? 0
              : [...queryTokens].filter((token) => docTokens.has(token)).length / queryTokens.size;
          const substring = `${row.source_name} ${row.content}`.toLowerCase().includes(query) ? 1 : 0;
          const lexicalScore = Math.max(overlap, substring);
          const semanticScore = 0.6 * vectorScore + 0.4 * lexicalScore;
          return {
            ...row,
            semantic_score: semanticScore,
            vector_score: vectorScore,
            lexical_score: lexicalScore,
            score: semanticScore,
          };
        })
        .filter((row) => row.semantic_score > 0.05)
        .sort((a, b) => b.semantic_score - a.semantic_score)
        .slice(0, args.p_limit ?? 6)
        .map(({ embedding, ...rest }) => rest);
      return { data: scored, error: null };
    },
  };
  return { db, state };
}

const fake = makeFakeDb();
const embeddings = load("apps/web/lib/central-rag/embeddings.ts");
const store = load("apps/web/lib/workspace-rag/store.ts", {
  "@/lib/supabase/server": { supabaseAdmin: () => fake.db },
});

// Shared fakes for Central search / LLM / quota used by free-chat + fusion.
const shared = {
  centralImpl: async () => [],
  centralCalls: [],
  llmImpl: async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" }),
  llmCalls: [],
  llmStreamImpl: async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" }),
  llmStreamCalls: [],
  reserveCalls: [],
  activeWs: WS_A,
  denyPermission: false,
};

const sharedMocks = {
  "@/lib/supabase/server": { supabaseAdmin: () => fake.db },
  "@/lib/central-rag/search": {
    searchCentralKnowledge: async (query, options) => {
      shared.centralCalls.push([query, options]);
      return shared.centralImpl(query, options);
    },
  },
  "@/lib/ai/adapters/server": {
    callServerLlm: async (prompt, options) => {
      shared.llmCalls.push([prompt, options]);
      return shared.llmImpl(prompt, options);
    },
    callServerLlmStream: async (messages, options) => {
      shared.llmStreamCalls.push([messages, options]);
      return shared.llmStreamImpl(messages, options);
    },
  },
  "@/lib/rail/guest-quota": {
    hashGuestIp: (ip) => `hashed:${ip}`,
    guestQuotaDay: () => "2026-12-10",
    reserveGuestQuota: async (ipHash, day, limit) => {
      shared.reserveCalls.push([ipHash, day, limit]);
      return true;
    },
  },
  "@/lib/rail/rate-limit": {
    clientIpKey: (headers) => headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
  },
  "@/lib/workspaces/scoped": {
    activeWorkspaceId: async () => shared.activeWs,
    requireWorkspacePermission: async () => {
      if (shared.denyPermission) throw new Error("workspace permission denied: items.manage");
    },
  },
  "@/lib/variant": { assertWritable: () => {} },
};

const freeChat = load("apps/web/lib/central-rag/free-chat.ts", sharedMocks);
const fusion = load("apps/web/lib/workspace-rag/fusion-router.ts", sharedMocks);
const personaMatcher = load("apps/web/lib/workspace-rag/persona-matcher.ts", sharedMocks);
const register = load("apps/web/lib/workspace-rag/register.ts", sharedMocks);
const handoff = load("apps/web/lib/workspace-rag/handoff.ts", sharedMocks);
const knowledgeRoute = load("apps/web/app/api/workspace/knowledge/route.ts", sharedMocks);
const fusionRoute = load("apps/web/app/api/workspace/fusion-chat/route.ts", sharedMocks);

function resetShared() {
  shared.centralImpl = async () => [];
  shared.centralCalls = [];
  shared.llmImpl = async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" });
  shared.llmCalls = [];
  shared.llmStreamImpl = async () => ({ ok: false, code: "provider_error", provider: "gemini", model: "x", message: "no key" });
  shared.llmStreamCalls = [];
  shared.reserveCalls = [];
  shared.activeWs = WS_A;
  shared.denyPermission = false;
}

function centralResult(over = {}) {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    cluster_key: "video-ads-cluster",
    title: "Thai brands shift budgets to short video ads",
    summary: "Ecommerce brands move budgets to shoppable short video on TikTok and Reels",
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 2,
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
        title: "Insecure mirror",
        url: "http://example.com/insecure",
        source_domain: "example.com",
        source_tier: 3,
        published_at: null,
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

// ------------------------------------------- Phase 1.4 weak-hit abstention

function chatRequest(body) {
  return new Request("http://localhost:3000/api/central/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
}

test("Phase 1.4: weak Central hits below 0.18 without a direct match abstain as no_data", async () => {
  resetShared();
  const query = "quantum blockchain consulting demand in Thailand";
  shared.centralImpl = async () => [
    centralResult({
      semantic_score: 0.1,
      title: "Local bakery wins national bread award",
      summary: "Sourdough bakers celebrated the prize this weekend in Chiang Mai",
    }),
  ];
  const res = await freeChat.handleFreeChatRequest(chatRequest({ message: query, lang: "en" }), {
    nowFn: () => new Date("2026-12-11T09:00:00.000Z"),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.receipt.confidenceTier, "no_data");
  assert.equal(body.receipt.verifiedSourceCount, 0);
  assert.equal(shared.llmCalls.length, 0, "LLM must not be called for dropped weak hits");

  // Same weak score but a direct query-token match keeps the hit citable.
  shared.centralImpl = async () => [
    centralResult({
      semantic_score: 0.1,
      title: "Quantum blockchain consulting demand rises in Thailand",
      summary: "Firms report quantum blockchain consulting demand growth this quarter",
    }),
  ];
  const res2 = await freeChat.handleFreeChatRequest(chatRequest({ message: query, lang: "en" }), {
    nowFn: () => new Date("2026-12-11T09:00:00.000Z"),
  });
  const body2 = await res2.json();
  assert.notEqual(body2.receipt.confidenceTier, "no_data");
  assert.ok(body2.receipt.verifiedSourceCount > 0);
});

test("filterWeakCentralResults implements the 0.18 floor with direct-match rescue", () => {
  const weak = centralResult({ semantic_score: 0.17, title: "Bakery award", summary: "bread prize" });
  const strong = centralResult({ semantic_score: 0.5, title: "Bakery award", summary: "bread prize" });
  const direct = centralResult({ semantic_score: 0.02, title: "Quantum demand", summary: "consulting" });
  assert.deepEqual(freeChat.filterWeakCentralResults("quantum consulting", [weak]), []);
  assert.deepEqual(freeChat.filterWeakCentralResults("quantum consulting", [strong]), [strong]);
  assert.deepEqual(freeChat.filterWeakCentralResults("quantum consulting", [direct]), [direct]);
  assert.equal(freeChat.CENTRAL_MIN_SEMANTIC_SCORE, 0.18);
});

// ------------------------------------------------ chunking & extraction

test("chunkDocumentText packs long text into bounded overlapping chunks", () => {
  const sentence = "Pricing strategy and discount planning for retail brands in Thailand.";
  const text = Array.from({ length: 80 }, () => sentence).join(" ");
  const chunks = store.chunkDocumentText(text);
  assert.ok(chunks.length >= 3, `expected multiple chunks, got ${chunks.length}`);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 1200, `chunk exceeds 1200 chars: ${chunk.length}`);
    assert.ok(chunk.trim().length > 0);
  }
  assert.deepEqual(store.chunkDocumentText("   \n  "), []);
  assert.deepEqual(store.chunkDocumentText("short note"), ["short note"]);
});

test("csvToText renders quoted CSV as header: value lines", () => {
  const csv = 'product,price\n"sourdough, large","199"\nplain loaf,299\n';
  const text = store.csvToText(csv);
  assert.match(text, /product: sourdough, large/);
  assert.match(text, /price: 199/);
  assert.match(text, /plain loaf/);
});

function buildStoredZip(entries) {
  const parts = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += local.length + nameBuf.length + data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, centralDir, eocd]));
}

test("extractPdfText decodes literal and Flate streams; extractDocxText reads document.xml", () => {
  const pdfHead = Buffer.from("%PDF-1.4\n1 0 obj <<>> stream\n(Hello Workspace PDF) Tj\nendstream\n", "latin1");
  const flate = zlib.deflateSync(Buffer.from("[(Flate PDF Text)] TJ", "latin1"));
  const pdfTail = Buffer.from("\nendstream\n%%EOF", "latin1");
  const pdfMiddle = Buffer.from("2 0 obj <<>> stream\n", "latin1");
  const pdf = new Uint8Array(Buffer.concat([pdfHead, pdfMiddle, flate, pdfTail]));
  const pdfText = store.extractPdfText(pdf);
  assert.match(pdfText, /Hello Workspace PDF/);
  assert.match(pdfText, /Flate PDF Text/);

  const xml =
    "<w:document><w:body>" +
    "<w:p><w:r><w:t>Quarterly pricing plan</w:t></w:r></w:p>" +
    "<w:p><w:r><w:t>Discount ten percent</w:t></w:r></w:p>" +
    "</w:body></w:document>";
  const docx = buildStoredZip([{ name: "word/document.xml", data: Buffer.from(xml, "utf8") }]);
  const docxText = store.extractDocxText(docx);
  assert.match(docxText, /Quarterly pricing plan/);
  assert.match(docxText, /Discount ten percent/);
});

test("extractWorkspaceDocumentText reduces a fetched URL to readable text", async () => {
  const html =
    "<html><head><title>Ignore me</title><style>.x{}</style></head><body>" +
    "<script>var secret=1</script><h1>Competitor Pricing</h1><p>New menu prices start at 199 baht.</p>" +
    "</body></html>";
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => "text/html" },
    text: async () => html,
    arrayBuffer: async () => new TextEncoder().encode(html).buffer,
  });
  const text = await store.extractWorkspaceDocumentText(
    { sourceType: "competitor_url", url: "https://example.com/pricing" },
    { fetchImpl },
  );
  assert.match(text, /Competitor Pricing/);
  assert.match(text, /199 baht/);
  assert.ok(!text.includes("secret"), "scripts must be stripped");
});

// ------------------------------------------- (a) workspace isolation + citation

test("(a) Workspace B receives zero rows from Workspace A and A cites its exact file name", async () => {
  fake.state.rows.length = 0;
  fake.state.rpcCalls.length = 0;

  const ingestedA = await store.ingestWorkspaceDocument({
    workspaceId: WS_A,
    sourceType: "note",
    sourceName: "Q4 Pricing Deck",
    text: "Q4 pricing plan: launch discount ten percent for enterprise seats, pricing floor approved by finance. ".repeat(6),
  }, { client: fake.db });
  assert.equal(ingestedA.ok, true);
  assert.ok(ingestedA.chunkCount >= 1);

  await store.ingestWorkspaceDocument({
    workspaceId: WS_B,
    sourceType: "note",
    sourceName: "Warehouse Logistics Plan",
    text: "Warehouse logistics plan: forklift routes, pallet staging, and night shift rota for the distribution center. ".repeat(4),
  }, { client: fake.db });

  const fromB = await store.searchWorkspaceKnowledge(WS_B, "Q4 pricing plan launch discount", { client: fake.db });
  assert.equal(
    fromB.filter((row) => row.workspace_id === WS_A).length,
    0,
    "Workspace B must never receive Workspace A rows",
  );
  assert.ok(!fromB.some((row) => row.source_name === "Q4 Pricing Deck"));
  for (const call of fake.state.rpcCalls) {
    assert.equal(call[1].p_workspace_id, WS_B);
  }

  const fromA = await store.searchWorkspaceKnowledge(WS_A, "Q4 pricing plan launch discount", { client: fake.db });
  assert.ok(fromA.length > 0, "Workspace A should find its own pricing chunk");
  assert.ok(fromA.every((row) => row.workspace_id === WS_A));
  assert.equal(fromA[0].source_name, "Q4 Pricing Deck", "exact private file citation");

  // Pure offline ranking mirror enforces the same isolation without a DB.
  const mixed = [
    {
      id: "a1", workspace_id: WS_A, source_type: "note", source_name: "Q4 Pricing Deck",
      content: "Q4 pricing plan launch discount ten percent",
      embedding: embeddings.embedTextLocal("Q4 pricing plan launch discount ten percent"),
    },
    {
      id: "b1", workspace_id: WS_B, source_type: "note", source_name: "Warehouse Logistics Plan",
      content: "Q4 pricing plan launch discount review for forklifts",
      embedding: embeddings.embedTextLocal("Q4 pricing plan launch discount review for forklifts"),
    },
  ];
  const ranked = store.rankWorkspaceKnowledgeChunks(
    mixed,
    "pricing plan discount",
    embeddings.embedTextLocal("pricing plan discount"),
    WS_B,
  );
  assert.ok(ranked.length > 0);
  assert.ok(ranked.every((row) => row.workspace_id === WS_B));

  const documentsA = await store.listWorkspaceDocuments(WS_A, { client: fake.db });
  assert.deepEqual(documentsA.map((doc) => doc.source_name), ["Q4 Pricing Deck"]);
  assert.equal(documentsA[0].chunkCount, ingestedA.chunkCount);
  const documentsB = await store.listWorkspaceDocuments(WS_B, { client: fake.db });
  assert.deepEqual(documentsB.map((doc) => doc.source_name), ["Warehouse Logistics Plan"]);
});

// ------------------------------------------------- (b) fusion router benchmark

const CENTRAL_PROMPTS = [
  "What are the latest Thai market trends today?",
  "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?",
  "What's trending in Thai consumer behavior this week?",
  "Latest news on TikTok marketing in Thailand?",
  "ผู้บริโภคไทยสนใจเรื่องอะไรในสัปดาห์นี้?",
  "How are Thai brands spending on short video ads right now?",
  "What is happening in the Thai social media industry today?",
  "ข่าวการตลาดวันนี้มีประเด็นไหนบ้าง?",
  "Which consumer trends are moving the Thai market right now?",
  "Give me an overview of Thailand's digital advertising industry",
];

const PRIVATE_PROMPTS = [
  "According to our Q4 pricing deck, what discount did we plan?",
  "In the PDF I uploaded, what is our refund policy?",
  "From our internal notes, what did we decide about hiring?",
  "เอกสารของเราพูดถึงยอดขายไว้อย่างไร?",
  "What does the document we uploaded say about our delivery fees?",
  "ค้นหาในไฟล์ที่อัปโหลดของเรา เรื่องนโยบายคืนเงิน",
  "Based on our brand guidelines, what tone should we use?",
  "What did we write in our spreadsheet about warehouse costs?",
  "ข้อมูลภายในของเรามีแผนเปิดสาขาไหม?",
  "In my notes from the workshop, what pricing experiment did we run?",
];

const FUSION_PROMPTS = [
  "Compare our Q4 pricing deck with current Thai market trends",
  "How does our bakery menu pricing compare to market trends in Bangkok today?",
  "เปรียบเทียบราคาในเอกสารของเรากับเทรนด์ตลาดปัจจุบัน",
  "Based on our uploaded competitor sheet and today's market signals, where is the gap?",
  "How should our brand respond to today's short-video trend in Thailand?",
  "Combine insights from our uploaded sales report with the latest consumer trends",
  "What gap exists between our menu prices in the spreadsheet and Thai market prices today?",
  "เทียบเอกสารของเรากับตลาดปัจจุบัน ควรปรับอะไร?",
  "Using our internal competitor notes and current market data, what should we change next?",
  "How does our Q4 sales plan align with this week's Thai consumer trends?",
];

test("(b) 30-prompt Fusion Router benchmark reaches at least 90% accuracy", () => {
  const cases = [
    ...CENTRAL_PROMPTS.map((prompt) => [prompt, "central"]),
    ...PRIVATE_PROMPTS.map((prompt) => [prompt, "private"]),
    ...FUSION_PROMPTS.map((prompt) => [prompt, "fusion"]),
  ];
  assert.equal(cases.length, 30);
  let correct = 0;
  const misses = [];
  for (const [prompt, expected] of cases) {
    const actual = fusion.classifyQueryRoute(prompt, true);
    if (actual === expected) correct += 1;
    else misses.push(`${expected} != ${actual}: ${prompt}`);
  }
  const accuracy = correct / cases.length;
  assert.ok(accuracy >= 0.9, `accuracy ${(accuracy * 100).toFixed(1)}% misses:\n${misses.join("\n")}`);
  // Without workspace context every query can only route to Central.
  for (const [prompt] of cases) {
    assert.equal(fusion.classifyQueryRoute(prompt, false), "central");
  }
});

test("fusion runs Central and Private searches in parallel and cites both evidences", async () => {
  resetShared();
  const calls = [];
  let resolveCentral;
  const centralPromise = new Promise((resolve) => {
    resolveCentral = resolve;
  });
  const privateRow = {
    id: "priv-1",
    workspace_id: WS_A,
    source_type: "note",
    source_name: "Q4 Pricing Deck",
    source_url: null,
    chunk_index: 0,
    content: "Q4 pricing plan: launch discount ten percent for enterprise seats",
    metadata: {},
    created_at: "2026-12-10T00:00:00.000Z",
    semantic_score: 0.8,
    vector_score: 0.8,
    lexical_score: 0.8,
    score: 0.8,
  };
  const pending = fusion.runFusionQuery("Compare our Q4 pricing deck with current Thai market trends", {
    workspaceId: WS_A,
    searchCentralFn: () => {
      calls.push("central");
      return centralPromise;
    },
    searchPrivateFn: async () => {
      calls.push("private");
      return [privateRow];
    },
    callLlmFn: async () => ({ ok: false, code: "x" }),
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([...calls].sort(), ["central", "private"], "both searches start before either resolves");
  resolveCentral([centralResult()]);
  const result = await pending;
  assert.equal(result.route, "fusion");
  assert.equal(result.ok, true);
  assert.equal(result.centralReceipt.confidenceTier, "high_consensus");
  assert.deepEqual(result.centralReceipt.sources.map((s) => s.url), ["https://brandbuffet.in.th/short-video-budgets"]);
  assert.equal(result.privateSources[0].source_name, "Q4 Pricing Deck");
  assert.match(result.reply, /https:\/\/brandbuffet\.in\.th\/short-video-budgets/);
  assert.match(result.reply, /\[Q4 Pricing Deck\]/);
  assert.equal(typeof result.latencyMs, "number");
});

test("fusion deterministic fallback deduplicates by primary verified URL preferring non-digest and cleans digest prefixes", async () => {
  resetShared();
  const sharedUrl = "https://brandbuffet.in.th/short-video-budgets";
  const digest = centralResult({
    id: "44444444-4444-4444-8444-444444444444",
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary:
      "- Digest copy title: digest copy should yield to the real result - Second digest bullet",
    sources: [
      {
        title: "BrandBuffet: short video budgets",
        url: sharedUrl,
        source_domain: "brandbuffet.in.th",
        source_tier: 1,
        published_at: null,
      },
    ],
  });
  const real = centralResult();
  const other = centralResult({
    id: "55555555-5555-4555-8555-555555555555",
    cluster_key: "other-market-story",
    title: "Other market story",
    summary: "Other verified market summary",
    sources: [
      {
        title: "Example: other story",
        url: "https://example.com/other-market-story",
        source_domain: "example.com",
        source_tier: 2,
        published_at: null,
      },
    ],
  });
  const result = await fusion.runFusionQuery("What are the latest Thai market trends today?", {
    workspaceId: WS_A,
    lang: "en",
    searchCentralFn: async () => [digest, real, other],
    searchPrivateFn: async () => [],
    callLlmFn: async () => ({ ok: false }),
  });
  assert.equal(result.route, "central");
  assert.ok(!result.reply.includes("Weekly Industry Digest"), result.reply);
  assert.ok(!result.reply.includes("digest copy should yield"), result.reply);
  assert.match(result.reply, /Thai brands shift budgets to short video ads/);
  assert.match(result.reply, /Other market story/);
  assert.equal(
    result.reply.split(sharedUrl).length - 1,
    1,
    "the shared primary verified URL is cited once after dedup (existing inline-citation contract)",
  );

  // Digest-only: nested `- Weekly Industry Digest — …: - ` prefix is cleaned.
  const digestOnly = centralResult({
    id: "66666666-6666-4666-8666-666666666666",
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary: "- Alpha market story: alpha summary - Beta market story: beta summary",
    sources: [
      {
        title: "Example: alpha story",
        url: "https://example.com/alpha-market-story",
        source_domain: "example.com",
        source_tier: 1,
        published_at: null,
      },
    ],
  });
  const digestOnlyResult = await fusion.runFusionQuery(
    "What are the latest Thai market trends today?",
    {
      workspaceId: WS_A,
      lang: "en",
      searchCentralFn: async () => [digestOnly],
      searchPrivateFn: async () => [],
      callLlmFn: async () => ({ ok: false }),
    },
  );
  assert.ok(!digestOnlyResult.reply.includes("Weekly Industry Digest"), digestOnlyResult.reply);
  assert.match(digestOnlyResult.reply, /- Alpha market story: alpha summary/);
  assert.match(digestOnlyResult.reply, /Beta market story: beta summary/);
  assert.match(digestOnlyResult.reply, /\(https:\/\/example\.com\/alpha-market-story\)/);
});

test("fusion single-source routes call only their own knowledge source", async () => {
  resetShared();
  let centralCalls = 0;
  let privateCalls = 0;
  const centralOnly = await fusion.runFusionQuery("What are the latest Thai market trends today?", {
    workspaceId: WS_A,
    searchCentralFn: async () => {
      centralCalls += 1;
      return [centralResult()];
    },
    searchPrivateFn: async () => {
      privateCalls += 1;
      return [];
    },
    callLlmFn: async () => ({ ok: false }),
  });
  assert.equal(centralOnly.route, "central");
  assert.equal(centralCalls, 1);
  assert.equal(privateCalls, 0);
  assert.deepEqual(centralOnly.privateSources, []);

  const privateOnly = await fusion.runFusionQuery("According to our Q4 pricing deck, what discount did we plan?", {
    workspaceId: WS_A,
    searchCentralFn: async () => {
      centralCalls += 1;
      return [centralResult()];
    },
    searchPrivateFn: async () => {
      privateCalls += 1;
      return [{
        id: "p1", workspace_id: WS_A, source_type: "note", source_name: "Q4 Pricing Deck",
        source_url: null, chunk_index: 0, content: "Launch discount ten percent for enterprise seats",
        metadata: {}, created_at: null, semantic_score: 0.9, vector_score: 0.9, lexical_score: 0.9, score: 0.9,
      }];
    },
    callLlmFn: async () => ({ ok: false }),
  });
  assert.equal(privateOnly.route, "private");
  assert.equal(centralCalls, 1, "private route must not query Central");
  assert.equal(privateCalls, 1);
  assert.match(privateOnly.reply, /\[Q4 Pricing Deck\]/);
  assert.equal(privateOnly.centralReceipt.confidenceTier, "no_data");
});

test("fusion router passes plain-text options (responseMimeType null, low effort, 25s) to callLlmFn", async () => {
  resetShared();
  let seenOptions = null;
  const result = await fusion.runFusionQuery("What are the latest Thai market trends today?", {
    workspaceId: WS_A,
    searchCentralFn: async () => [centralResult()],
    searchPrivateFn: async () => [],
    callLlmFn: async (_prompt, options) => {
      seenOptions = options;
      return {
        ok: true,
        text: "Grounded answer from verified sources",
        provider: "sensenova",
        model: "sensenova-6.8-flash",
      };
    },
  });
  assert.equal(result.route, "central");
  assert.equal(result.reply, "Grounded answer from verified sources");
  assert.equal(result.provider, "sensenova", "LLM success surfaces provider metadata");
  assert.equal(result.model, "sensenova-6.8-flash", "LLM success surfaces the server-reported model");
  assert.equal(result.reasoningEffort, "low");
  assert.equal(seenOptions.responseMimeType, null);
  assert.equal(seenOptions.reasoningEffort, "low");
  assert.equal(seenOptions.timeoutMs, 25_000);
});

test("fusion payload accepts reasoningEffort high/low and rejects other values", () => {
  const high = fusion.validateFusionChatPayload({ message: "deep question", reasoningEffort: "high" });
  assert.equal(high.ok, true);
  assert.equal(high.value.reasoningEffort, "high");

  const low = fusion.validateFusionChatPayload({ message: "quick question", reasoningEffort: "low" });
  assert.equal(low.ok, true);
  assert.equal(low.value.reasoningEffort, "low");

  const absent = fusion.validateFusionChatPayload({ message: "plain question" });
  assert.equal(absent.ok, true);
  assert.ok(!("reasoningEffort" in absent.value), "absent reasoningEffort stays absent (defaults to low downstream)");

  const invalid = fusion.validateFusionChatPayload({ message: "question", reasoningEffort: "medium" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid_request");
});

test("fusion Deep Analysis (high) uses the 90s timeout and surfaces effort + LLM metadata", async () => {
  resetShared();
  const result = await fusion.runFusionQuery("What are the latest Thai market trends today?", {
    workspaceId: WS_A,
    lang: "en",
    reasoningEffort: "high",
    searchCentralFn: async () => [centralResult()],
    searchPrivateFn: async () => [],
    callLlmFn: async (_prompt, options) => {
      assert.equal(options.reasoningEffort, "high");
      assert.equal(options.timeoutMs, 90_000);
      return {
        ok: true,
        text: "Deep grounded answer",
        provider: "cloudflare",
        model: "@cf/google/gemma-4-26b-a4b-it",
      };
    },
  });
  assert.equal(result.reply, "Deep grounded answer");
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(result.reasoningEffort, "high");
});

// ------------------------------------------------- (c) persona false positive

test("(c) 'huawei watch d3' never triggers high priority for a non-wearable persona", () => {
  const bakeryPersona = {
    business_name: "Sakura House",
    products: "Japanese lunch sets and bakery bread",
    audience: "Office workers in Bangkok",
    goals: "Grow weekday lunch orders",
    competitors: "Sushi House",
    watch_topics: ["office lunch"],
  };
  const signal = {
    title: "Huawei Watch D3 launched with new fitness tracking",
    summary: "Huawei Watch D3 smartwatch brings advanced wearable health sensors to runners",
    url: "https://example.com/huawei-watch-d3",
  };
  const result = personaMatcher.scoreSignalAgainstPersona(signal, bakeryPersona);
  assert.notEqual(result.priority, "high");
  assert.notEqual(result.tier, "high");
  assert.equal(result.domainMismatch, true);
  assert.ok(result.signalDomains.includes("wearable"), JSON.stringify(result.signalDomains));
  assert.ok(!result.personaDomains.includes("wearable"));

  // Positive control: a genuinely relevant competitor signal still scores high.
  const relevant = personaMatcher.scoreSignalAgainstPersona(
    {
      title: "Sushi House launches weekday office lunch promotion in Bangkok",
      summary: "Sushi House offers weekday office lunch sets for Bangkok office workers to grow lunch orders with Japanese bakery bread",
      url: "https://example.com/sushi-house-lunch",
    },
    bakeryPersona,
  );
  assert.equal(relevant.priority, "high", JSON.stringify(relevant));
});

// ------------------------------------------------- (d) Thai register purity

test("(d) normalized replies contain zero mixed Thai politeness markers across 20 replies", () => {
  const topics = [
    "เทรนด์วิดีโอสั้น", "ราคาตลาดวันนี้", "พฤติกรรมผู้บริโภค", "แคมเปญเทศกาล", "ยอดขายไตรมาสนี้",
    "คู่แข่งรายใหม่", "ช่องทาง TikTok", "คอนเทนต์ช่วงเย็น", "งบโฆษณา", "ฐานลูกค้าเดิม",
    "สินค้าใหม่", "โปรโมชันกลางสัปดาห์", "รีวิวจากลูกค้า", "ตลาดต่างจังหวัด", "ฤดูกาลขาย",
    "พันธมิตรร้านค้า", "แพ็กเกจสมาชิก", "คอนเทนต์วิดีโอสั้น", "ยอดค้นหาแบรนด์", "เทศกาลปลายปี",
  ];
  assert.equal(topics.length, 20);
  const replies = topics.map(
    (topic, index) =>
      `สรุปเรื่อง${topic}ชุดที่ ${index + 1} ออกแล้วครับ ข้อมูลนี้ตรวจสอบจากหลายแหล่งค่ะ รายละเอียดอยู่ในรายงานนะคะ`,
  );
  replies.forEach((reply, index) => {
    assert.equal(register.hasMixedThaiRegister(reply), true, "fixture replies start mixed");
    const target = index % 2 === 0 ? "khrap" : "ka";
    const normalized = register.normalizeThaiRegister(reply, target);
    assert.equal(register.hasMixedThaiRegister(normalized), false, normalized);
    assert.equal(register.detectThaiRegister(normalized), target);
    if (target === "khrap") {
      assert.ok(!normalized.includes("ค่ะ") && !normalized.includes("คะ"), normalized);
    } else {
      assert.ok(!normalized.includes("ครับ"), normalized);
    }
  });
  // Fusion replies are normalized too (Thai deterministic replies use khrap by default).
  assert.equal(register.detectThaiRegister(register.normalizeThaiRegister("เสร็จแล้วค่ะ ครับผม", "ka")), "ka");
});

// ------------------------------------------------- (e) guest persona pre-draft

test("(e) guest-to-onboarding handoff pre-drafts a Business Persona from the free-chat prompt", () => {
  const prompt =
    "I run a bakery in Bangkok selling sourdough bread to office workers. " +
    "Our goal is to increase weekday lunch orders. Competitors are Sushi House and BreadTalk.";
  const draft = handoff.buildPersonaDraftFromPrompt(prompt);
  assert.equal(draft.persona_status, "draft");
  assert.match(draft.products.toLowerCase(), /sourdough/);
  assert.match(draft.audience.toLowerCase(), /office workers/);
  assert.match(draft.goals.toLowerCase(), /increase weekday lunch orders/);
  assert.match(draft.market ?? "", /Bangkok/);
  assert.match(draft.competitors ?? "", /Sushi House/);
  assert.match(draft.competitors ?? "", /BreadTalk/);

  // The same draft is reachable through the register module re-export.
  assert.equal(typeof register.buildPersonaDraftFromPrompt, "function");
  assert.deepEqual(register.buildPersonaDraftFromPrompt(prompt), draft);

  const empty = handoff.buildPersonaDraftFromPrompt("   ");
  assert.equal(empty.persona_status, "draft");
  assert.equal(empty.products, "");

  const params = new URLSearchParams(`handoffPrompt=${encodeURIComponent(prompt)}`);
  assert.equal(handoff.readHandoffPromptFromSearchParams(params), prompt);
});

// --------------------------------------------------------- route handlers

function apiRequest(pathName, body, extraHeaders = {}) {
  return new Request(`http://localhost:3000${pathName}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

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

test("knowledge route enforces workspace scope on list, search, and ingest", async () => {
  resetShared();
  const rowsBefore = fake.state.rows.length;

  const mismatch = await knowledgeRoute.GET(apiRequest(`/api/workspace/knowledge?workspaceId=${WS_B}`));
  assert.equal(mismatch.status, 403);

  const listed = await knowledgeRoute.GET(apiRequest(`/api/workspace/knowledge?workspaceId=${WS_A}`));
  assert.equal(listed.status, 200);
  const listedBody = await listed.json();
  assert.equal(listedBody.ok, true);
  assert.ok(listedBody.documents.every((doc) => doc.source_name !== "Warehouse Logistics Plan"));

  const searched = await knowledgeRoute.GET(
    apiRequest(`/api/workspace/knowledge?workspaceId=${WS_A}&q=${encodeURIComponent("pricing plan discount")}`),
  );
  assert.equal(searched.status, 200);
  const searchedBody = await searched.json();
  assert.ok(searchedBody.results.length > 0);
  assert.ok(searchedBody.results.every((row) => row.workspace_id === WS_A));

  const badIngest = await knowledgeRoute.POST(
    apiRequest("/api/workspace/knowledge", {
      workspaceId: WS_B,
      sourceType: "note",
      sourceName: "Intruder Note",
      text: "pricing plan discount attempt from another workspace",
    }),
  );
  assert.equal(badIngest.status, 403);
  assert.equal(fake.state.rows.length, rowsBefore, "cross-workspace ingest must not insert rows");

  const ingested = await knowledgeRoute.POST(
    apiRequest("/api/workspace/knowledge", {
      workspaceId: WS_A,
      sourceType: "note",
      sourceName: "Route Ingest Note",
      text: "Route ingest note about pricing plan discount governance for the workspace team",
    }),
  );
  assert.equal(ingested.status, 200);
  const ingestedBody = await ingested.json();
  assert.equal(ingestedBody.ok, true);
  assert.ok(ingestedBody.chunkCount >= 1);
  assert.ok(fake.state.rows.some((row) => row.workspace_id === WS_A && row.source_name === "Route Ingest Note"));
});

test("fusion-chat route returns the documented shape and rejects workspace mismatch", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  const ok = await fusionRoute.POST(
    apiRequest("/api/workspace/fusion-chat", {
      message: "What are the latest Thai market trends today?",
      workspaceId: WS_A,
      lang: "en",
    }),
  );
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(Object.keys(body).sort(), ["centralReceipt", "latencyMs", "ok", "privateSources", "reply", "route"]);
  assert.equal(body.route, "central");
  assert.deepEqual(body.centralReceipt.sources.map((s) => s.url), ["https://brandbuffet.in.th/short-video-budgets"]);

  const mismatch = await fusionRoute.POST(
    apiRequest("/api/workspace/fusion-chat", {
      message: "What are the latest Thai market trends today?",
      workspaceId: WS_B,
    }),
  );
  assert.equal(mismatch.status, 403);

  const invalid = await fusionRoute.POST(apiRequest("/api/workspace/fusion-chat", { message: "   " }));
  assert.equal(invalid.status, 400);
});

test("fusion-chat route declares maxDuration 120 for the Deep Analysis LLM budget", () => {
  const route = fs.readFileSync(
    path.join(ROOT, "apps/web/app/api/workspace/fusion-chat/route.ts"),
    "utf8",
  );
  assert.match(route, /export const maxDuration = 120;/);
});

test("fusion-chat SSE streams meta, delta, then done with the exact JSON payload", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmStreamImpl = async (_messages, options) => {
    options.onDelta?.("Grounded ");
    options.onDelta?.("streamed answer");
    return { ok: true, text: "Grounded streamed answer", provider: "sensenova", model: "x" };
  };

  const request = apiRequest(
    "/api/workspace/fusion-chat",
    { message: "What are the latest Thai market trends today?", workspaceId: WS_A, lang: "en" },
    { Accept: "text/event-stream" },
  );
  const res = await fusionRoute.POST(request);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "no-store");

  const text = await res.text();
  const frames = parseSseFrames(text);
  assert.ok(text.indexOf("event: meta") < text.indexOf("event: delta"), "meta precedes deltas");
  assert.ok(text.indexOf("event: delta") < text.indexOf("event: done"), "deltas precede done");
  assert.equal(frames[0].event, "meta");
  assert.equal(frames[0].data.route, "central");
  assert.deepEqual(
    frames[0].data.centralReceipt.sources.map((s) => s.url),
    ["https://brandbuffet.in.th/short-video-budgets"],
  );
  assert.deepEqual(frames[0].data.privateSources, []);

  const deltas = frames.filter((frame) => frame.event === "delta").map((frame) => frame.data.text);
  assert.deepEqual(deltas, ["Grounded ", "streamed answer"]);

  const done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.deepEqual(Object.keys(done.data).sort(), [
    "centralReceipt",
    "latencyMs",
    "model",
    "ok",
    "privateSources",
    "provider",
    "reasoningEffort",
    "reply",
    "route",
  ]);
  assert.equal(done.data.provider, "sensenova");
  assert.equal(done.data.model, "x");
  assert.equal(done.data.reasoningEffort, "low");
  assert.equal(done.data.route, "central");
  assert.equal(done.data.reply, "Grounded streamed answer");
  assert.equal(done.data.provider, "sensenova");
  assert.deepEqual(
    done.data.centralReceipt.sources.map((s) => s.url),
    ["https://brandbuffet.in.th/short-video-budgets"],
  );

  assert.equal(shared.llmStreamCalls.length, 1);
  assert.equal(shared.llmCalls.length, 0, "SSE path must not use the non-streaming call");
  const [messages, options] = shared.llmStreamCalls[0];
  assert.ok(Array.isArray(messages), "callServerLlmStream takes chat messages");
  assert.ok(!messages[0].content.includes("https://"), "LLM prompt must contain no URL");
  assert.ok(!/(^|\n)\s*(Route|เส้นทางคำตอบ)\s*:/.test(messages[0].content), "prompt must contain no route line");
  assert.match(messages[0].content, /\[1\][^\n]*Thai brands shift budgets/);
  assert.ok(messages[0].content.includes("brandbuffet.in.th"), "prompt prints publisher domain only");
  assert.equal(options.reasoningEffort, "low");
  assert.equal(options.timeoutMs, 25_000);
  assert.equal(options.signal, request.signal);
});

test("fusion-chat SSE falls back to the deterministic reply when streaming fails, and normalizes Thai done replies", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmStreamImpl = async () => ({
    ok: false,
    code: "provider_error",
    provider: "sensenova",
    model: "x",
    message: "down",
  });

  const res = await fusionRoute.POST(
    apiRequest(
      "/api/workspace/fusion-chat",
      { message: "What are the latest Thai market trends today?", workspaceId: WS_A, lang: "en" },
      { Accept: "text/event-stream" },
    ),
  );
  assert.equal(res.status, 200);
  const frames = parseSseFrames(await res.text());
  assert.equal(frames[0].event, "meta");
  const done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.match(done.data.reply, /https:\/\/brandbuffet\.in\.th\/short-video-budgets/);
  assert.deepEqual(
    Object.keys(done.data).sort(),
    ["centralReceipt", "latencyMs", "ok", "privateSources", "reply", "route"],
    "deterministic fallback done payload carries no LLM metadata",
  );
  const fallbackDeltas = frames
    .filter((frame) => frame.event === "delta")
    .map((frame) => frame.data.text)
    .join("");
  assert.equal(fallbackDeltas, done.data.reply, "fallback reply is emitted as a delta");

  // Thai streamed replies are normalized to one register in the done payload.
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmStreamImpl = async (_messages, options) => {
    options.onDelta?.("สรุปเสร็จแล้วค่ะ ครับผม");
    return { ok: true, text: "สรุปเสร็จแล้วค่ะ ครับผม", provider: "sensenova", model: "x" };
  };
  const thaiRes = await fusionRoute.POST(
    apiRequest(
      "/api/workspace/fusion-chat",
      { message: "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?", workspaceId: WS_A, lang: "th" },
      { Accept: "text/event-stream" },
    ),
  );
  const thaiFrames = parseSseFrames(await thaiRes.text());
  const thaiDone = thaiFrames.at(-1);
  assert.equal(thaiDone.event, "done");
  assert.equal(register.hasMixedThaiRegister(thaiDone.data.reply), false, thaiDone.data.reply);
  assert.ok(!thaiDone.data.reply.includes("ค่ะ"), thaiDone.data.reply);
});

test("fusion-chat keeps exact JSON when Accept is not text/event-stream", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmImpl = async () => ({
    ok: true,
    text: "json fusion reply",
    provider: "sensenova",
    model: "x",
  });
  const res = await fusionRoute.POST(
    apiRequest("/api/workspace/fusion-chat", {
      message: "What are the latest Thai market trends today?",
      workspaceId: WS_A,
      lang: "en",
    }),
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), [
    "centralReceipt",
    "latencyMs",
    "model",
    "ok",
    "privateSources",
    "provider",
    "reasoningEffort",
    "reply",
    "route",
  ]);
  assert.equal(body.provider, "sensenova");
  assert.equal(body.model, "x");
  assert.equal(body.reasoningEffort, "low");
  assert.equal(body.reply, "json fusion reply");
  assert.equal(shared.llmCalls.length, 1);
  assert.equal(shared.llmStreamCalls.length, 0, "JSON path must not call the streaming model");
});

test("fusion-chat route forwards reasoningEffort high (90s) and surfaces metadata in JSON", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmImpl = async () => ({
    ok: true,
    text: "deep json reply",
    provider: "cloudflare",
    model: "@cf/google/gemma-4-26b-a4b-it",
  });
  const res = await fusionRoute.POST(
    apiRequest("/api/workspace/fusion-chat", {
      message: "What are the latest Thai market trends today?",
      workspaceId: WS_A,
      lang: "en",
      reasoningEffort: "high",
    }),
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.reply, "deep json reply");
  assert.equal(body.provider, "cloudflare");
  assert.equal(body.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(body.reasoningEffort, "high");
  assert.equal(shared.llmCalls.length, 1);
  assert.equal(shared.llmCalls[0][1].reasoningEffort, "high");
  assert.equal(shared.llmCalls[0][1].timeoutMs, 90_000);

  const invalid = await fusionRoute.POST(
    apiRequest("/api/workspace/fusion-chat", {
      message: "What are the latest Thai market trends today?",
      workspaceId: WS_A,
      reasoningEffort: "medium",
    }),
  );
  assert.equal(invalid.status, 400);
});

test("fusion-chat SSE Deep Analysis (high) uses 90s and includes effort + metadata in done", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];
  shared.llmStreamImpl = async (_messages, options) => {
    assert.equal(options.reasoningEffort, "high");
    assert.equal(options.timeoutMs, 90_000);
    options.onDelta?.("deep streamed answer");
    return {
      ok: true,
      text: "deep streamed answer",
      provider: "sensenova",
      model: "sensenova-6.8-flash",
    };
  };
  const res = await fusionRoute.POST(
    apiRequest(
      "/api/workspace/fusion-chat",
      {
        message: "What are the latest Thai market trends today?",
        workspaceId: WS_A,
        lang: "en",
        reasoningEffort: "high",
      },
      { Accept: "text/event-stream" },
    ),
  );
  assert.equal(res.status, 200);
  const frames = parseSseFrames(await res.text());
  const done = frames.at(-1);
  assert.equal(done.event, "done");
  assert.equal(done.data.reply, "deep streamed answer");
  assert.equal(done.data.provider, "sensenova");
  assert.equal(done.data.model, "sensenova-6.8-flash");
  assert.equal(done.data.reasoningEffort, "high");
});

test("knowledge-hub Deep Analysis segmented control sends reasoningEffort and shows honest waiting copy", () => {
  const hub = fs.readFileSync(
    path.join(ROOT, "apps/web/components/workspace/knowledge-hub.tsx"),
    "utf8",
  );
  assert.match(
    hub,
    /const \[reasoningEffort, setReasoningEffort\] = useState<"low" \| "high">\("low"\)/,
    "reasoningEffort defaults to low",
  );
  assert.ok(hub.includes("ตอบไว"), "fast mode label");
  assert.ok(hub.includes("วิเคราะห์ลึก (~45–60 วิ)"), "deep mode label with honest duration");
  assert.ok(hub.includes("aria-pressed={reasoningEffort === \"low\"}"), "low segment pressed state");
  assert.ok(hub.includes("aria-pressed={reasoningEffort === \"high\"}"), "high segment pressed state");
  assert.ok((hub.match(/<fieldset/g) ?? []).length >= 2, "peer fieldset beside the register control");
  assert.ok(hub.includes("reasoningEffort"), "reasoningEffort is sent to fusion-chat");
  assert.match(
    hub,
    /กำลังค้นหาแหล่งตลาดและเอกสารของคุณ\$\{registerParticle\}…/,
    "low waiting copy matches register",
  );
  assert.match(
    hub,
    /กำลังวิเคราะห์เชิงลึก \(อาจใช้เวลา ~45–60 วินาที\)\$\{registerParticle\}…/,
    "high waiting copy matches register + duration",
  );
  // Deep-mode buttons are shadcn Buttons with explicit type, pressed state, 48px targets.
  for (const label of ["ตอบไว", "วิเคราะห์ลึก (~45–60 วิ)"]) {
    const buttonIndex = hub.indexOf(`>\n                    ${label}`) >= 0 ? hub.indexOf(label) : hub.indexOf(label);
    const tagStart = hub.lastIndexOf("<Button", buttonIndex);
    const tag = hub.slice(tagStart, hub.indexOf(">", tagStart));
    assert.ok(tag.includes('type="button"'), `${label} button needs explicit type`);
    assert.ok(tag.includes("aria-pressed"), `${label} button needs aria-pressed`);
    assert.ok(tag.includes("min-h-12 px-4"), `${label} button needs 48px touch target`);
  }
});

test("fusion-chat SSE pre-stream failures stay plain JSON (403 workspace mismatch, 400 validation)", async () => {
  resetShared();
  shared.centralImpl = async () => [centralResult()];

  const mismatch = await fusionRoute.POST(
    apiRequest(
      "/api/workspace/fusion-chat",
      { message: "What are the latest Thai market trends today?", workspaceId: WS_B },
      { Accept: "text/event-stream" },
    ),
  );
  assert.equal(mismatch.status, 403);
  assert.match(mismatch.headers.get("content-type") ?? "", /application\/json/);
  const mismatchText = await mismatch.text();
  assert.ok(!mismatchText.includes("event:"), "workspace mismatch must not open an SSE stream");
  assert.equal(JSON.parse(mismatchText).code, "workspace_scope_mismatch");
  assert.equal(shared.llmStreamCalls.length, 0);

  const invalid = await fusionRoute.POST(
    apiRequest(
      "/api/workspace/fusion-chat",
      { message: "   " },
      { Accept: "text/event-stream" },
    ),
  );
  assert.equal(invalid.status, 400);
  const invalidBody = await invalid.json();
  assert.equal(invalidBody.code, "invalid_request");
});

test("fusion LLM prompt dedupes Central by primary verified URL and caps Central and private evidence", async () => {
  resetShared();
  const sharedUrl = "https://brandbuffet.in.th/short-video-budgets";
  const digest = centralResult({
    id: "77777777-7777-4777-8777-777777777777",
    cluster_key: "digest-2026-W50-media",
    title: "Weekly Industry Digest — media (2026-W50)",
    summary: "Digest copy that should yield to the real result",
    sources: [
      {
        title: "BrandBuffet: short video budgets",
        url: sharedUrl,
        source_domain: "brandbuffet.in.th",
        source_tier: 1,
        published_at: null,
      },
    ],
  });
  const real = centralResult({
    id: "88888888-8888-4888-8888-888888888888",
    cluster_key: "shared-evidence-cluster",
    title: "R".repeat(200),
    summary: "S".repeat(300),
    sources: [
      {
        title: "BrandBuffet: short video budgets",
        url: sharedUrl,
        source_domain: "brandbuffet.in.th",
        source_tier: 1,
        published_at: null,
      },
    ],
  });
  const unique = (n) =>
    centralResult({
      id: `99999999-9999-4999-8999-${String(n).padStart(12, "0")}`,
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
  const privateRow = (n) => ({
    id: `priv-${n}`,
    workspace_id: WS_A,
    source_type: "note",
    source_name: `PrivateDoc${n}`,
    source_url: null,
    chunk_index: 0,
    content: `doc${n}-` + "P".repeat(300),
    metadata: {},
    created_at: null,
    semantic_score: 0.9,
    vector_score: 0.9,
    lexical_score: 0.9,
    score: 0.9,
  });

  let seenPrompt = null;
  const result = await fusion.runFusionQuery(
    "Compare our Q4 pricing deck with current Thai market trends",
    {
      workspaceId: WS_A,
      lang: "en",
      searchCentralFn: async () => [digest, real, unique(1), unique(2), unique(3), unique(4)],
      searchPrivateFn: async () => [1, 2, 3, 4, 5, 6].map(privateRow),
      callLlmFn: async (prompt, options) => {
        seenPrompt = prompt;
        assert.equal(options.reasoningEffort, "low");
        assert.equal(options.timeoutMs, 25_000);
        return { ok: true, text: "ok", provider: "sensenova", model: "x" };
      },
    },
  );
  assert.equal(result.route, "fusion");
  assert.ok(seenPrompt, "LLM must be called with the fusion prompt");

  // Central: deduped by primary verified URL, capped at 4, title<=120, summary<=220.
  assert.ok(!seenPrompt.includes("Weekly Industry Digest"), seenPrompt);
  assert.equal(seenPrompt.split(sharedUrl).length - 1, 0, "prompt must contain no URL at all");
  assert.ok(!seenPrompt.includes("https://"), seenPrompt);
  assert.ok(!/(^|\n)\s*(Route|เส้นทางคำตอบ)\s*:/.test(seenPrompt), "no route line in prompt");
  const marketLines = seenPrompt.split("\n").filter((line) => /^- \[\d+\] /.test(line));
  assert.equal(marketLines.length, 4, "Central evidence capped at 4 items");
  assert.match(marketLines[0], /^- \[1\] /);
  assert.match(marketLines[1], /^- \[2\] /);
  assert.match(marketLines[3], /^- \[4\] .*\((example\.com|brandbuffet\.in\.th)\)$/);
  assert.ok(seenPrompt.includes("UniqueTitle1"));
  assert.ok(!seenPrompt.includes("UniqueTitle4"), "fifth deduped Central item is capped out");
  assert.ok(!seenPrompt.includes("R".repeat(121)), "Central title truncated at 120 chars");
  assert.ok(!seenPrompt.includes("S".repeat(221)), "Central summary truncated at 220 chars");

  // Private: capped at 4 items, content <= 220 chars.
  assert.ok(seenPrompt.includes("[PrivateDoc1]"));
  assert.ok(seenPrompt.includes("[PrivateDoc4]"));
  assert.ok(!seenPrompt.includes("[PrivateDoc5]"), "fifth private item is capped out");
  assert.ok(!seenPrompt.includes("P".repeat(221)), "private content truncated at 220 chars");
});

test("fusion LLM prompt (th+en) has no route line and no https://, evidence numbered [1] with domain only", async () => {
  resetShared();
  const prompts = {};
  for (const [lang, query] of [
    ["th", "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?"],
    ["en", "What are the latest Thai market trends today?"],
  ]) {
    await fusion.runFusionQuery(query, {
      workspaceId: WS_A,
      lang,
      searchCentralFn: async () => [centralResult()],
      searchPrivateFn: async () => [],
      callLlmFn: async (prompt, options) => {
        prompts[lang] = prompt;
        assert.equal(options.timeoutMs, 25_000, "low timeout is 25_000");
        return { ok: true, text: "ok", provider: "sensenova", model: "x" };
      },
    });
  }
  for (const lang of ["th", "en"]) {
    const prompt = prompts[lang];
    assert.ok(prompt, `prompt captured for ${lang}`);
    assert.ok(!prompt.includes("https://"), `${lang} prompt must contain no https://\n${prompt}`);
    assert.ok(!prompt.includes("เส้นทางคำตอบ"), `${lang} prompt must not mention the route label`);
    assert.ok(!/(^|\n)\s*Route\s*:/.test(prompt), `${lang} prompt must contain no Route: line`);
    assert.match(prompt, /\[1\][^\n]*Thai brands shift budgets/);
    assert.ok(prompt.includes("(brandbuffet.in.th)"), `${lang} prompt prints publisher domain only`);
    assert.ok(prompt.includes("[1]"), "citation instruction uses [n]");
  }
});

test("stripUrlsFromReply removes http/https URLs and collapses leftover empty parentheses", () => {
  assert.equal(typeof fusion.stripUrlsFromReply, "function");
  assert.equal(fusion.stripUrlsFromReply("See https://example.com/a now."), "See now.");
  assert.equal(fusion.stripUrlsFromReply("See http://example.com/a now"), "See now");
  assert.equal(fusion.stripUrlsFromReply("See (https://example.com/a) now"), "See now");
  assert.equal(fusion.stripUrlsFromReply("See (https://example.com/a)."), "See.");
  assert.equal(fusion.stripUrlsFromReply("Text [1] stays intact"), "Text [1] stays intact");
  assert.equal(freeChat.stripUrlsFromReply("Go to https://example.com/x"), "Go to ");
});

test("fusion LLM replies strip URLs in non-streamed and streamed paths; receipt sources unchanged", async () => {
  resetShared();
  const withUrl = "Answer [1] — see https://brandbuffet.in.th/short-video-budgets (https://example.com/other) now";
  const plain = await fusion.runFusionQuery("What are the latest Thai market trends today?", {
    workspaceId: WS_A,
    lang: "en",
    searchCentralFn: async () => [centralResult()],
    searchPrivateFn: async () => [],
    callLlmFn: async () => ({ ok: true, text: withUrl, provider: "sensenova", model: "x" }),
  });
  assert.ok(!plain.reply.includes("https://"), plain.reply);
  assert.ok(!plain.reply.includes("()"), plain.reply);
  assert.deepEqual(plain.centralReceipt.sources.map((s) => s.url), [
    "https://brandbuffet.in.th/short-video-budgets",
  ]);

  const deltas = [];
  const streamed = await fusion.runFusionQueryStream(
    "What are the latest Thai market trends today?",
    {
      workspaceId: WS_A,
      lang: "en",
      searchCentralFn: async () => [centralResult()],
      searchPrivateFn: async () => [],
    },
    {
      onDelta: (text) => deltas.push(text),
      callLlmStreamFn: async (_messages, options) => {
        assert.equal(options.timeoutMs, 25_000, "streamed low timeout is 25_000");
        options.onDelta?.(withUrl);
        return { ok: true, text: withUrl, provider: "sensenova", model: "x" };
      },
    },
  );
  assert.ok(!streamed.reply.includes("https://"), streamed.reply);
  assert.ok(!streamed.reply.includes("()"), streamed.reply);
  assert.ok(!deltas.join("").includes("https://"), deltas.join(""));
  assert.deepEqual(streamed.centralReceipt.sources.map((s) => s.url), [
    "https://brandbuffet.in.th/short-video-budgets",
  ]);
});

// ------------------------------------------------- migration & UI wiring

test("Phase 2.1 migration declares the scoped table, RLS, and hybrid RPC", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261210030000_phase2_private_workspace_rag.sql"),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.workspace_knowledge_chunks/);
  for (const column of [
    "workspace_id uuid not null references public.workspaces",
    "source_type text not null check (source_type in ('pdf', 'docx', 'csv', 'url', 'competitor_url', 'note'))",
    "source_name text not null",
    "source_url text",
    "chunk_index integer not null default 0",
    "content text not null",
    "metadata jsonb not null default '{}'::jsonb",
    "embedding vector(768)",
    "search_vector tsvector generated always as",
    "created_at timestamptz not null default now()",
  ]) {
    assert.ok(sql.includes(column), `migration missing: ${column}`);
  }
  assert.match(sql, /enable row level security/);
  assert.match(sql, /is_workspace_member\(workspace_id\)/);
  assert.match(sql, /search_workspace_knowledge\(\s*p_workspace_id uuid,\s*p_query text,\s*p_embedding vector\(768\)/);
  assert.match(sql, /set search_path = public, extensions, pg_temp/);
  assert.match(sql, /c\.workspace_id = p_workspace_id/);
  assert.match(sql, /0\.6 \* .*vector_score \+ 0\.4 \* .*lexical_score/);
  assert.match(sql, /grant execute on function public\.search_workspace_knowledge/);
  assert.match(sql, /grant all on public\.workspace_knowledge_chunks to service_role/);
});

test("/live/knowledge UI uses shadcn primitives, semantic tokens, and h2->h3 hierarchy", () => {
  const hub = fs.readFileSync(path.join(ROOT, "apps/web/components/workspace/knowledge-hub.tsx"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "apps/web/app/live/(shell)/knowledge/page.tsx"), "utf8");
  const pageTitle = fs.readFileSync(path.join(ROOT, "apps/web/components/live/page-title.tsx"), "utf8");

  for (const primitive of ["Button", "Badge", "Card", "Input", "Textarea", "Tabs", "Alert"]) {
    assert.ok(hub.includes(primitive), `hub must use the ${primitive} primitive`);
    assert.ok(hub.includes(`@/components/ui/`), "primitives must come from components/ui");
  }
  assert.ok(hub.indexOf("<h2") >= 0 && hub.indexOf("<h2") < hub.indexOf("<h3"), "h2 must precede h3 (layout renders h1)");
  assert.ok(!hub.includes("<h1"), "hub must not add a second h1 under the shell layout h1");

  const buttons = [...hub.matchAll(/<Button\b[^>]*>/g)].map((match) => match[0]);
  assert.ok(buttons.length >= 4, "expected register, send/stop, retry, and ingest buttons");
  for (const buttonTag of buttons) {
    assert.ok(/\btype="/.test(buttonTag), `Button without explicit type: ${buttonTag}`);
  }
  // TabsTrigger renders a native <button type="button"> inside the shadcn
  // primitive (same pattern as existing TabsTrigger usages); every literal
  // <Button> above carries an explicit type instead.

  assert.ok(hub.includes("min-h-12"), "mobile touch targets must be 48px (min-h-12)");
  assert.ok(hub.includes("gap-"), "spacing must be parent-owned gap");
  assert.ok(hub.includes("handoffPrompt") || page.includes("handoffPrompt"), "handoff prompt wiring");
  assert.ok(page.includes("KnowledgeHub"), "page renders the hub");
  assert.ok(page.includes("readHandoffPromptFromSearchParams"));
  assert.ok(pageTitle.includes('"/live/knowledge"'), "shell page title must know /live/knowledge");
  for (const navFile of ["apps/web/components/live/sidebar.tsx", "apps/web/components/live/mobile-nav.tsx"]) {
    const nav = fs.readFileSync(path.join(ROOT, navFile), "utf8");
    assert.ok(nav.includes('href: "/live/knowledge"'), `${navFile} must link to /live/knowledge`);
  }

  assert.ok(!hub.includes("!important"), "no !important in the hub");
  assert.ok(!/z-\[|zIndex|style=\{\{/.test(hub), "no hardcoded z-index or static inline styles");
  for (const tokenClass of ["bg-background", "text-foreground", "text-muted-foreground", "border-border"]) {
    assert.ok(hub.includes(tokenClass), `hub must use semantic token class ${tokenClass}`);
  }
});
