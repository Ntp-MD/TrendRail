// Inline Search Now collector must write the NOT NULL user_id and the active workspace,
// exactly like the Python collector (backend/db.py:_item_row). Regression: the upsert used
// to omit both, so every inline collect failed with a NOT NULL violation.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const { loadTsModule } = require("./load-ts.cjs");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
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
      return loadTsModule(base.endsWith(".ts") ? base : `${base}.ts`);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const OWNER = "owner-user-0000";
const WORKSPACE = "workspace-0000";

function client(existing = [], upserted = []) {
  // Chainable, awaitable query: .eq/.is/.limit return the same thenable query object.
  const query = {
    eq: () => query,
    is: () => query,
    limit: () => query,
    then: (resolve, reject) => Promise.resolve({ data: existing, error: null }).then(resolve, reject),
  };
  return {
    from: () => ({
      select: () => query,
      upsert: (rows, opts) => {
        upserted.push({ rows, opts });
        return { select: async () => ({ data: rows.map((_, i) => ({ id: i })), error: null }) };
      },
    }),
  };
}

function loadMerge(db) {
  return load("apps/web/lib/collect/merge.ts", {
    "@/lib/supabase/server": { supabaseAdmin: () => db },
  });
}

function item(over = {}) {
  return {
    url: "https://example.com/a",
    title: "A real title",
    body: "body",
    source: "youtube",
    keyword: "AI",
    author: "ch",
    channel_url: "https://example.com/ch",
    score: 5,
    views: 10,
    metric: "views",
    created: "today",
    published: "2026-11-18T00:00:00Z",
    created_at: "2026-11-18T00:00:00Z",
    asset: null,
    ...over,
  };
}

test("workspace collect stamps user_id and workspace_id on every row", async () => {
  const upserted = [];
  const merge = loadMerge(client([], upserted));
  const result = await merge.mergeItems([item()], "AI", WORKSPACE, OWNER);

  assert.equal(result.added, 1);
  assert.equal(upserted.length, 1);
  const row = upserted[0].rows[0];
  assert.equal(row.user_id, OWNER, "user_id must be set (NOT NULL column)");
  assert.equal(row.workspace_id, WORKSPACE, "workspace_id must carry the active workspace");
  assert.equal(upserted[0].opts.onConflict, "workspace_id,keyword_key,canonical_url");
});

test("legacy collect stamps user_id and omits workspace_id", async () => {
  const upserted = [];
  const merge = loadMerge(client([], upserted));
  await merge.mergeItems([item()], "AI", null, OWNER);

  const row = upserted[0].rows[0];
  assert.equal(row.user_id, OWNER);
  assert.equal(Object.hasOwn(row, "workspace_id"), false);
  assert.equal(upserted[0].opts.onConflict, "user_id,keyword_key,canonical_url");
});

test("GNews 'none' metric becomes null to satisfy items_metric_check", async () => {
  const upserted = [];
  const merge = loadMerge(client([], upserted));
  await merge.mergeItems(
    [item({ source: "gnews", metric: "none" }), item({ source: "youtube", metric: "views", url: "https://example.com/v", title: "Video" })],
    "AI",
    WORKSPACE,
    OWNER,
  );

  const rows = upserted[0].rows;
  assert.equal(rows.find((r) => r.source === "gnews").metric, null);
  assert.equal(rows.find((r) => r.source === "youtube").metric, "views");
  assert.ok(rows.every((r) => r.metric === null || ["views", "plays", "likes"].includes(r.metric)));
});

test("no user_id ever leaves mergeItems, even with several survivors", async () => {
  const upserted = [];
  const merge = loadMerge(client([], upserted));
  await merge.mergeItems(
    [item({ url: "https://example.com/1", title: "One" }), item({ url: "https://example.com/2", title: "Two" })],
    "AI",
    WORKSPACE,
    OWNER,
  );
  assert.ok(upserted[0].rows.every((r) => r.user_id === OWNER && r.workspace_id === WORKSPACE));
});
