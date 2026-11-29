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

const context = { workspaceId: "ws-1", accountId: "acct-1", role: "editor" };

function item(id, overrides = {}) {
  return {
    id,
    workspaceId: "ws-1",
    title: `Item ${id}`,
    content: `Body ${id}`,
    url: `https://example.test/${id}`,
    source: "gnews",
    keyword: "lunch",
    score: 10,
    views: 100,
    publishedAt: "2026-11-27T00:00:00Z",
    ...overrides,
  };
}

function evidence(itemValue) {
  return {
    id: `W:item:${itemValue.id}`,
    kind: "workspace",
    sourceId: itemValue.id,
    title: itemValue.title,
    url: itemValue.url,
    content: itemValue.content,
    publishedAt: itemValue.publishedAt,
    checkedAt: "2026-11-29T00:00:00Z",
    workspaceId: itemValue.workspaceId,
    metadata: { source: itemValue.source, keyword: itemValue.keyword },
  };
}

function fakeDeps(overrides = {}) {
  return {
    async searchRecords(input) {
      return { ok: true, value: { items: [item("1"), item("2")], total: 2 } };
    },
    async aggregateRecords() {
      return { ok: true, value: { value: 100, rows: 2 } };
    },
    async getRecord(input) {
      return input.id === "1" && input.workspaceId === "ws-1"
        ? { ok: true, value: item("1") }
        : { ok: false, code: "empty" };
    },
    async assertAccess(input) {
      return input.source !== "analyses";
    },
    async getContext(input) {
      return {
        ok: true,
        value: { evidence: [evidence(item("context"))], value: { topic: input.topic } },
      };
    },
    async searchWeb(input) {
      return {
        status: "ok",
        sources: [
          {
            title: "Public",
            url: "https://example.com/public",
            domain: "example.com",
            checkedAt: "2026-11-29T00:00:00Z",
            excerpt: "Public evidence",
          },
        ],
      };
    },
    productFact(id) {
      return id === "overview"
        ? { id: "overview", labelEn: "Overview", textEn: "Overview help", href: "/live" }
        : null;
    },
    ...overrides,
  };
}

function toolsWith(deps) {
  const module = loadTs("lib/rail/tools.ts", {
    "@/lib/rail/tool-data": deps,
    "@/lib/rail/retrieval": { searchPublicWeb: (query) => deps.searchWeb(query) },
    "@/lib/rail/product-knowledge": { railProductFact: (id) => deps.productFact(id) },
  });
  return module.createRailTools(deps);
}

test("search and get tools enforce scope, filters, and row caps", async () => {
  const deps = fakeDeps();
  const tools = toolsWith(deps);
  const searched = await tools.run("search_workspace_records", { query: "lunch", limit: 50 }, context);
  assert.equal(searched.ok, true);
  assert.equal(searched.evidence.length, 2);
  const missing = await tools.run("get_workspace_record", { id: "1" }, { ...context, workspaceId: "ws-2" });
  assert.deepEqual(missing, { ok: false, code: "unauthorized" });
  assert.deepEqual(await tools.run("search_workspace_records", { query: "", limit: 2 }, context), {
    ok: false,
    code: "invalid",
  });
});

test("aggregate tool computes deterministic counts and sums with null handling", async () => {
  const deps = fakeDeps({
    async searchRecords() {
      return {
        ok: true,
        value: {
          items: [item("1", { views: 100, score: 10 }), item("2", { views: null, score: 20 })],
          total: 2,
        },
      };
    },
  });
  const result = await toolsWith(deps).run(
    "aggregate_workspace_records",
    { operation: "sum", field: "views", query: "lunch" },
    context,
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { operation: "sum", field: "views", value: 100, rows: 2 });
  assert.deepEqual(
    await toolsWith(deps).run("aggregate_workspace_records", { operation: "drop", field: "views" }, context),
    { ok: false, code: "invalid" },
  );
});

test("compare tool returns structured differences", async () => {
  const deps = fakeDeps({
    async searchRecords(input) {
      return {
        ok: true,
        value: {
          items: input.query === "left" ? [item("left", { score: 10 })] : [item("right", { score: 20 })],
          total: 1,
        },
      };
    },
  });
  const result = await toolsWith(deps).run(
    "compare_workspace_records",
    { left: { query: "left" }, right: { query: "right" }, field: "score" },
    context,
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { field: "score", left: 10, right: 20, difference: -10 });
});

test("viewer and restricted context sources fail closed", async () => {
  const deps = fakeDeps();
  const tools = toolsWith(deps);
  assert.deepEqual(
    await tools.run("search_workspace_records", { query: "lunch" }, { ...context, role: "viewer" }),
    { ok: false, code: "unauthorized" },
  );
  assert.deepEqual(
    await tools.run("get_workspace_context", { topic: "analyses" }, context),
    { ok: false, code: "unauthorized" },
  );
  const allowed = await tools.run("get_workspace_context", { topic: "profile" }, context);
  assert.equal(allowed.ok, true);
});

test("product and web tools remain read-only and evidence-backed", async () => {
  const deps = fakeDeps();
  const tools = toolsWith(deps);
  const product = await tools.run("get_product_knowledge", { id: "overview" }, context);
  assert.equal(product.ok, true);
  assert.equal(product.evidence[0].id, "K:overview");
  const web = await tools.run("search_public_web", { query: "coffee news" }, context);
  assert.equal(web.ok, true);
  assert.equal(web.evidence[0].kind, "web");
});
