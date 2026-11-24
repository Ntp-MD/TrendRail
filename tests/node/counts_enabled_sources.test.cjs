// The Integrations badge on the sidebar must count enabled integration settings,
// not the distinct sources that happen to appear in collected items.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const COUNTS = path.resolve(WEB, "lib/data/counts.ts");

function load(filename, mocks) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const target = path.resolve(WEB, `${id.slice(2)}.ts`);
      if (fs.existsSync(target)) return load(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function query(result) {
  const chain = {};
  for (const method of ["select", "is", "not", "in", "eq"]) chain[method] = () => chain;
  chain.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return chain;
}

const enabledSettings = [
  { sourceId: "youtube", enabled: true, keyHint: null },
  { sourceId: "tiktok", enabled: true, keyHint: null },
  { sourceId: "fbads", enabled: false, keyHint: null },
];

function mocks(variant, countResult) {
  return {
    "server-only": {},
    react: { cache: (fn) => fn },
    "@/lib/data/read-tables": { itemsTable: () => "items" },
    "@/lib/mock/fixtures": {
      MOCK_COUNTS: { items: 153, sources: 5, archive: 4, ads: 37 },
      MOCK_INTEGRATION_SETTINGS: enabledSettings,
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: (table) => query(table === "items" && countResult ? countResult : { data: [] }),
      }),
    },
    "@/lib/variant": { appVariant: () => variant },
    "@/lib/workspaces/scoped": { activeWorkspaceId: async () => "ws-1" },
    "@/lib/data/search-sources": {
      getEffectiveIntegrationSettings: async () => enabledSettings,
    },
    "@/lib/integrations/settings": {
      getIntegrationSettings: async () => enabledSettings,
    },
  };
}

test("prod Integrations count is the number of enabled settings", async () => {
  const { getCounts } = load(COUNTS, mocks("prod", true));
  const counts = await getCounts();
  assert.equal(counts.sources, 2);
});

test("mockup Integrations count is the number of enabled fixture settings", async () => {
  const { getCounts } = load(COUNTS, mocks("mockup", false));
  const counts = await getCounts();
  assert.equal(counts.sources, 2);
});
