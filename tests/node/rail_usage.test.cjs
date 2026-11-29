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

test("recordRailUsageWithClient validates and persists accounting events", async () => {
  const inserted = [];
  const client = {
    from: (table) => ({
      insert: (row) => {
        inserted.push({ table, row });
        return Promise.resolve({ error: null });
      },
    }),
  };
  const { recordRailUsageWithClient } = loadTs("lib/rail/usage.ts");
  await recordRailUsageWithClient(client, {
    workspaceId: "ws-1",
    accountId: "acct-1",
    operation: "retrieval",
    units: 3,
    latencyMs: 120,
    cacheHit: true,
  });
  assert.deepEqual(inserted[0], {
    table: "rail_usage_events",
    row: {
      workspace_id: "ws-1",
      account_id: "acct-1",
      operation: "retrieval",
      units: 3,
      latency_ms: 120,
      cache_hit: true,
    },
  });
  await assert.rejects(
    recordRailUsageWithClient(client, {
      operation: "embedding",
      units: 1,
      latencyMs: 10,
    }),
    /invalid/i,
  );
  await assert.rejects(
    recordRailUsageWithClient(client, {
      operation: "model",
      units: -1,
      latencyMs: 10,
    }),
    /invalid/i,
  );
});
