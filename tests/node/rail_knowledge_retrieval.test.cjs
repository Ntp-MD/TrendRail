const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function evidence(id, kind, overrides = {}) {
  return {
    id,
    kind,
    sourceId: id.split(":").slice(1).join(":"),
    title: id,
    content: `Evidence ${id}`,
    checkedAt: "2026-11-29T00:00:00Z",
    ...overrides,
  };
}

function deps(overrides = {}) {
  const calls = { workspace: [], global: [], web: [], usage: [] };
  return {
    calls,
    async searchWorkspace(input) {
      calls.workspace.push(input);
      return { ok: true, evidence: [evidence("W:item-1", "workspace")] };
    },
    async searchGlobal(input) {
      calls.global.push(input);
      return { ok: true, evidence: [evidence("K:overview", "product")] };
    },
    async searchWeb(input) {
      calls.web.push(input);
      return {
        status: "ok",
        sources: [
          {
            title: "Public result",
            url: "https://example.com/post",
            domain: "example.com",
            checkedAt: "2026-11-29T00:00:00Z",
            excerpt: "Public evidence",
          },
        ],
      };
    },
    async recordUsage(event) {
      calls.usage.push(event);
    },
    now: () => new Date("2026-11-29T00:00:00Z"),
    ...overrides,
  };
}

const member = { mode: "member", workspaceId: "ws-1", accountId: "acct-1", role: "editor" };
const guest = { mode: "guest", workspaceId: null, accountId: null, role: "viewer" };

test("decomposeRailQuery returns at most three focused subqueries", () => {
  const { decomposeRailQuery } = loadTs("lib/rail/knowledge-retrieval.ts");
  assert.deepEqual(decomposeRailQuery("Compare lunch offers and explain the price difference"), [
    "Compare lunch offers",
    "explain the price difference",
  ]);
  assert.equal(decomposeRailQuery("one and two and three and four").length, 3);
  assert.deepEqual(decomposeRailQuery("  "), []);
});

test("member retrieval combines scoped workspace and approved global evidence", async () => {
  const fake = deps();
  const { createRailKnowledgeRetriever } = loadTs("lib/rail/knowledge-retrieval.ts", {
    "@/lib/rail/knowledge-rpc": {
      searchRailWorkspaceKnowledge: (input) => fake.searchWorkspace(input),
      searchRailGlobalKnowledge: (input) => fake.searchGlobal(input),
    },
    "@/lib/rail/retrieval": {
      buildPublicSearchQuery: (message) => message,
      classifyRailIntent: () => ({ kind: "workspace", privateQuestion: true, wantsWeb: false }),
      searchPublicWeb: (input) => fake.searchWeb(input),
    },
    "@/lib/rail/usage": { recordRailUsage: (event) => fake.recordUsage(event) },
  });
  const retriever = createRailKnowledgeRetriever(fake);
  const result = await retriever.retrieve({ scope: member, message: "our lunch records", lang: "en" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.evidence.map((item) => item.id).sort(), ["K:overview", "W:item-1"]);
  assert.equal(fake.calls.web.length, 0);
  assert.equal(fake.calls.usage.length, 1);
});

test("guest retrieval never calls private workspace search", async () => {
  const fake = deps();
  const { createRailKnowledgeRetriever } = loadTs("lib/rail/knowledge-retrieval.ts", {
    "@/lib/rail/knowledge-rpc": {
      searchRailWorkspaceKnowledge: (input) => fake.searchWorkspace(input),
      searchRailGlobalKnowledge: (input) => fake.searchGlobal(input),
    },
    "@/lib/rail/retrieval": {
      buildPublicSearchQuery: (message) => message,
      classifyRailIntent: () => ({ kind: "web", privateQuestion: false, wantsWeb: true }),
      searchPublicWeb: (input) => fake.searchWeb(input),
    },
    "@/lib/rail/usage": { recordRailUsage: (event) => fake.recordUsage(event) },
  });
  const result = await createRailKnowledgeRetriever(fake).retrieve({
    scope: guest,
    message: "coffee market news",
    lang: "en",
  });
  assert.equal(result.ok, true);
  assert.equal(fake.calls.workspace.length, 0);
  assert.equal(fake.calls.web.length, 1);
});

test("private prompts skip public web and unauthorized scope fails closed", async () => {
  const fake = deps({
    searchWorkspace: async () => ({ ok: false, code: "unauthorized" }),
  });
  const { createRailKnowledgeRetriever } = loadTs("lib/rail/knowledge-retrieval.ts", {
    "@/lib/rail/knowledge-rpc": {
      searchRailWorkspaceKnowledge: (input) => fake.searchWorkspace(input),
      searchRailGlobalKnowledge: (input) => fake.searchGlobal(input),
    },
    "@/lib/rail/retrieval": {
      buildPublicSearchQuery: () => "safe public query",
      classifyRailIntent: () => ({ kind: "workspace", privateQuestion: true, wantsWeb: true }),
      searchPublicWeb: (input) => fake.searchWeb(input),
    },
    "@/lib/rail/usage": { recordRailUsage: (event) => fake.recordUsage(event) },
  });
  const result = await createRailKnowledgeRetriever(fake).retrieve({
    scope: member,
    message: "our private records and public market news",
    lang: "en",
  });
  assert.deepEqual(result, { ok: false, code: "scope_denied" });
  assert.equal(fake.calls.web.length, 0);
});

test("retrieval deduplicates, caps results, and caches per scope", async () => {
  const fake = deps({
    searchWorkspace: async () => ({
      ok: true,
      evidence: Array.from({ length: 20 }, (_, index) =>
        evidence(`W:item-${index}`, "workspace", { metadata: { source: "gnews" } }),
      ),
    }),
  });
  const scopedSearch = fake.searchWorkspace;
  fake.searchWorkspace = async (input) => {
    fake.calls.workspace.push(input);
    return scopedSearch(input);
  };
  const { createRailKnowledgeRetriever } = loadTs("lib/rail/knowledge-retrieval.ts", {
    "@/lib/rail/knowledge-rpc": {
      searchRailWorkspaceKnowledge: (input) => fake.searchWorkspace(input),
      searchRailGlobalKnowledge: (input) => fake.searchGlobal(input),
    },
    "@/lib/rail/retrieval": {
      buildPublicSearchQuery: () => null,
      classifyRailIntent: () => ({ kind: "workspace", privateQuestion: true, wantsWeb: false }),
      searchPublicWeb: (input) => fake.searchWeb(input),
    },
    "@/lib/rail/usage": { recordRailUsage: (event) => fake.recordUsage(event) },
  });
  const retriever = createRailKnowledgeRetriever(fake);
  const first = await retriever.retrieve({ scope: member, message: "records", lang: "en" });
  const second = await retriever.retrieve({ scope: member, message: "records", lang: "en" });
  assert.equal(first.ok, true);
  assert.ok(first.evidence.length <= 12);
  assert.equal(new Set(first.evidence.map((item) => item.id)).size, first.evidence.length);
  assert.equal(fake.calls.workspace.length, 1);
  assert.equal(second.ok, true);
  const other = await retriever.retrieve({
    scope: { ...member, workspaceId: "ws-2" },
    message: "records",
    lang: "en",
  });
  assert.equal(other.ok, true);
  assert.equal(fake.calls.workspace.length, 2);
});

test("bilingual Monitor answers and lexical evidence agree on preview availability", async () => {
  const { productKnowledgeReply } = loadTs("lib/rail/product-knowledge.ts");
  const { prepareGlobalKnowledgeArtifacts } = loadTs("lib/rail/global-knowledge.ts");
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const { lexicalScore } = loadTs("lib/rail/knowledge-lexical.ts");
  const artifacts = prepareGlobalKnowledgeArtifacts();
  const fake = deps({
    searchGlobal: async ({ query }) => ({
      ok: true,
      evidence: artifacts.map(row => ({
        row, score: lexicalScore({ query, title: row.title, content: row.content }),
      })).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 1)
        .map(({ row }) => evidence("K:" + row.sourceId, "product", { content: row.content })),
    }),
    classifyIntent: () => ({ privateQuestion: false, wantsWeb: false }),
    buildPublicQuery: () => null,
  });
  const { createRailKnowledgeRetriever } = loadTs("lib/rail/knowledge-retrieval.ts", {
    "@/lib/rail/knowledge-rpc": {}, "@/lib/rail/retrieval": {}, "@/lib/rail/usage": {},
  });
  const retriever = createRailKnowledgeRetriever(fake);
  for (const [lang, question, availability] of [
    ["en", "What is Price monitor?", "under development"],
    ["th", "อธิบาย ติดตามราคา", "อยู่ระหว่างพัฒนา"],
  ]) {
    const baseline = productKnowledgeReply(question, lang);
    assert.ok(baseline?.text.includes(availability));
    assert.ok(planRailRetrieval({ message: question, scope: guest }).tools.includes("get_product_knowledge"));
    const result = await retriever.retrieve({ scope: guest, message: question, lang, allowWeb: false });
    const supported = rows => rows.some(row => row.id === "K:monitor" && row.content.includes(availability));
    assert.ok(result.ok && supported(result.evidence));
    assert.equal(supported([evidence("K:items", "product")]), false);
  }
});
