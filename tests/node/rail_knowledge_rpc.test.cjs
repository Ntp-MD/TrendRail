const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, fakeClient) {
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
    if (id === "@/lib/supabase/ssr") return { createSupabaseServerClient: async () => fakeClient };
    if (id === "@/lib/supabase/server") throw new Error("interactive private retrieval must not use service role");
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), fakeClient);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), fakeClient);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function row(overrides = {}) {
  return {
    evidence_id: "W:item-1",
    source_type: "workspace",
    source_id: "item-1",
    title: "Lunch promotion",
    url: "/live/items/item-1",
    content: "Siam Kitchen lunch set promotion.",
    published_at: "2026-11-27T00:00:00Z",
    checked_at: "2026-11-29T00:00:00Z",
    workspace_id: "ws-1",
    metadata: { source: "gnews" },
    lexical_score: 0.82,
    ...overrides,
  };
}

function clientWith(result) {
  const calls = [];
  return {
    calls,
    rpc: (name, params) => {
      calls.push({ name, params });
      const query = {
        abortSignal: (signal) => query,
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    },
  };
}

test("workspace knowledge search uses authenticated RPC and maps evidence", async () => {
  const fake = clientWith({ data: [row()], error: null });
  const { searchRailWorkspaceKnowledge } = loadTs("lib/rail/knowledge-rpc.ts", fake);
  const result = await searchRailWorkspaceKnowledge({
    workspaceId: "ws-1",
    query: "lunch promotion",
    limit: 5,
    filters: { source: "gnews" },
  });
  assert.deepEqual(result, {
    ok: true,
    evidence: [
      {
        id: "W:item-1",
        kind: "workspace",
        sourceId: "item-1",
        title: "Lunch promotion",
        url: "/live/items/item-1",
        content: "Siam Kitchen lunch set promotion.",
        publishedAt: "2026-11-27T00:00:00Z",
        checkedAt: "2026-11-29T00:00:00Z",
        workspaceId: "ws-1",
        metadata: { source: "gnews" },
      },
    ],
  });
  assert.deepEqual(fake.calls[0], {
    name: "rail_search_workspace_knowledge",
    params: {
      p_workspace: "ws-1",
      p_query: "lunch promotion",
      p_limit: 5,
      p_filters: { source: "gnews" },
    },
  });
});

test("global knowledge search only returns approved product evidence", async () => {
  const fake = clientWith({
    data: [row({ evidence_id: "K:overview", source_type: "product", source_id: "overview", workspace_id: null })],
    error: null,
  });
  const { searchRailGlobalKnowledge } = loadTs("lib/rail/knowledge-rpc.ts", fake);
  const result = await searchRailGlobalKnowledge({ query: "overview", limit: 3 });
  assert.equal(result.ok, true);
  assert.equal(result.evidence[0].id, "K:overview");
  assert.equal(result.evidence[0].kind, "product");
  assert.deepEqual(fake.calls[0], {
    name: "rail_search_global_knowledge",
    params: { p_query: "overview", p_limit: 3 },
  });
});

test("knowledge search validates bounds and maps authorization failures", async () => {
  const fake = clientWith({ data: null, error: { code: "42501", message: "permission denied" } });
  const rpc = loadTs("lib/rail/knowledge-rpc.ts", fake);
  assert.deepEqual(await rpc.searchRailWorkspaceKnowledge({ workspaceId: "", query: "x", limit: 3 }), {
    ok: false,
    code: "invalid",
  });
  assert.deepEqual(await rpc.searchRailWorkspaceKnowledge({ workspaceId: "ws-1", query: "", limit: 3 }), {
    ok: false,
    code: "invalid",
  });
  assert.deepEqual(await rpc.searchRailWorkspaceKnowledge({ workspaceId: "ws-1", query: "x", limit: 99 }), {
    ok: false,
    code: "invalid",
  });
  assert.deepEqual(await rpc.searchRailWorkspaceKnowledge({ workspaceId: "ws-1", query: "x", limit: 3 }), {
    ok: false,
    code: "unauthorized",
  });
});
