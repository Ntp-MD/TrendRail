// Regression: one workspace integration-settings read per Overview request feeds
// both the source picker and Market eligibility. Rendering the full Overview
// page would need unrelated fixtures, so this combines explicit wiring
// assertions on page.tsx with the real getSearchSources on a stubbed DB.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const PAGE = path.resolve(WEB, "app/live/(shell)/page.tsx");

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
function loadTs(filename, mocks) {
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
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(WEB, `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

/** Scripted PostgREST client: counts queries and scopes rows like PostgREST would. */
function harness({ settings = [], connections = [] } = {}) {
  const state = { settings, connections, queries: [] };
  function rowsFor(table) {
    if (table === "integration_settings") return state.settings;
    if (table === "source_connections") return state.connections;
    return [];
  }
  const supabaseAdmin = () => ({
    from(table) {
      const query = { table, filters: [], selects: [] };
      state.queries.push(query);
      const builder = {
        select(columns) {
          query.selects.push(columns);
          return builder;
        },
        eq(column, value) {
          query.filters.push({ column, value });
          return builder;
        },
        then(resolve, reject) {
          const rows = rowsFor(table).filter((row) =>
            query.filters.every((filter) => row[filter.column] === filter.value),
          );
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  });
  const mocks = { "@/lib/supabase/server": { supabaseAdmin } };
  return {
    state,
    searchSources: loadTs(path.resolve(WEB, "lib/data/search-sources.ts"), mocks),
    marketPlan: loadTs(path.resolve(WEB, "lib/analysis/market-plan.ts"), mocks),
  };
}

function settingRow(workspaceId, sourceId, enabled, keyHint = null) {
  return {
    workspace_id: workspaceId,
    source_id: sourceId,
    enabled,
    key_hint: keyHint,
    key_ciphertext: "v1:synthetic:must-not-leak",
  };
}

const profile = {
  products: "Coffee beans",
  audience: "Cafe owners",
  market: "Thailand",
  goals: "",
};

/** The exact derivation Overview applies to the reused settings. */
function enabledFromSettings(settings) {
  return new Set(settings.filter((row) => row.enabled).map((row) => row.sourceId));
}

test("Overview wiring reuses getSearchSources settings with no direct reader", () => {
  const page = fs.readFileSync(PAGE, "utf8");

  assert.equal(
    (page.match(/getSearchSources\(workspaceId\)/g) ?? []).length,
    1,
    "Overview must call getSearchSources(workspaceId) exactly once",
  );
  assert.doesNotMatch(
    page,
    /getIntegrationSettings/,
    "redundant direct integration-settings reader must be gone",
  );
  assert.doesNotMatch(page, /integrationSettings/, "separate Promise slot must be gone");
  assert.match(
    page,
    /searchSources\.settings\.filter\(\(row\) => row\.enabled\)\.map\(\(row\) => row\.sourceId\)/,
    "enabledMarketSources must derive from the sanitized settings getSearchSources returned",
  );
  assert.match(page, /searchSources\.pickerList/, "picker still uses the same read");
  assert.match(
    page,
    /enabledMarketSources\.has\("gnews"\)/,
    "Market web eligibility still reads enabledMarketSources",
  );
  assert.doesNotMatch(
    page,
    /getSearchSources\(workspaceId\)\.catch/,
    "existing getSearchSources error behavior must be preserved, not swallowed",
  );
});

test("one workspace-scoped read feeds picker and Market; disabled gnews stays disabled", async () => {
  const { state, searchSources, marketPlan } = harness({
    settings: [
      settingRow("ws-1", "gnews", false),
      settingRow("ws-1", "youtube", true, "1234"),
      settingRow("ws-2", "gnews", true),
    ],
  });

  const result = await searchSources.getSearchSources("ws-1");

  // Single, workspace-scoped integration-settings read for the whole request.
  const reads = state.queries.filter((query) => query.table === "integration_settings");
  assert.equal(reads.length, 1, "expected exactly one integration_settings read");
  assert.deepEqual(reads[0].filters, [{ column: "workspace_id", value: "ws-1" }]);

  // Sanitized settings are the reusable payload; ws-2 rows never leak in.
  assert.deepEqual(result.settings, [
    { sourceId: "gnews", enabled: false, keyHint: null },
    { sourceId: "youtube", enabled: true, keyHint: "1234" },
  ]);
  for (const row of result.settings) {
    assert.deepEqual(Object.keys(row).sort(), ["enabled", "keyHint", "sourceId"]);
  }

  // Picker: disabled gnews is absent, enabled youtube is present.
  const pickerKeys = result.pickerList.map((source) => source.key);
  assert.equal(pickerKeys.includes("gnews"), false, "disabled gnews left the picker");
  assert.ok(pickerKeys.includes("youtube"), "enabled youtube stayed in the picker");

  // Market eligibility derived from the same settings keeps gnews disabled.
  const enabledMarketSources = enabledFromSettings(result.settings);
  assert.equal(enabledMarketSources.has("gnews"), false);
  assert.ok(enabledMarketSources.has("youtube"));
  const plan = marketPlan.buildMarketPlan({ profile, competitors: [], enabled: enabledMarketSources });
  assert.deepEqual(plan.questions, [], "disabled gnews must not produce Market questions");
  assert.ok(plan.gaps.includes("no-source"), "Market plan reports no-source when gnews is disabled");
});

test("enabled gnews remains eligible for picker and Market from the same read", async () => {
  const { state, searchSources, marketPlan } = harness({
    settings: [settingRow("ws-1", "gnews", true), settingRow("ws-1", "youtube", true)],
  });

  const result = await searchSources.getSearchSources("ws-1");

  const reads = state.queries.filter((query) => query.table === "integration_settings");
  assert.equal(reads.length, 1, "expected exactly one integration_settings read");

  const pickerKeys = result.pickerList.map((source) => source.key);
  assert.ok(pickerKeys.includes("gnews"), "enabled gnews is in the picker");

  const enabledMarketSources = enabledFromSettings(result.settings);
  assert.ok(enabledMarketSources.has("gnews"), "enabled gnews is Market-eligible");
  const plan = marketPlan.buildMarketPlan({ profile, competitors: [], enabled: enabledMarketSources });
  assert.ok(plan.questions.length > 0, "enabled gnews produces Market questions");
  assert.ok(plan.questions.every((question) => question.sources.includes("gnews")));
  assert.equal(plan.gaps.includes("no-source"), false);
});

test("null workspace performs zero integration-settings reads", async () => {
  const { state, searchSources } = harness({
    settings: [settingRow("ws-1", "gnews", true)],
  });

  const result = await searchSources.getSearchSources(null);

  assert.deepEqual(result.settings, []);
  assert.deepEqual(result.pickerList, []);
  assert.equal(enabledFromSettings(result.settings).size, 0);
  assert.equal(
    state.queries.filter((query) => query.table === "integration_settings").length,
    0,
    "null workspace must not read integration_settings",
  );
  assert.equal(state.queries.length, 0, "null workspace must not hit the DB at all");
});
