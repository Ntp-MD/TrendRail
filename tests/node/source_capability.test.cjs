// Focused fixture test for the source registry and connection reader (plan P2).
// No Supabase: the service client and app variant are scripted in-process.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const APP = path.resolve(__dirname, "..", "..", "apps/web");

/** Transpile a local TS module (and its local imports) with alias/mock hooks. */
function loadTs(filename, mocks = {}) {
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
      return loadTs(path.resolve(APP, `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function loadSources() {
  return loadTs(path.resolve(APP, "lib/data/sources.ts"));
}

function loadConnections(variant, rows = []) {
  const captures = { table: null, selects: [], filters: [] };
  let dbCalls = 0;
  const builder = {
    select(columns) {
      captures.selects.push(columns);
      return builder;
    },
    eq(column, value) {
      captures.filters.push({ column, value });
      return builder;
    },
    then(resolve, reject) {
      return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    },
  };
  const supabaseAdmin = () => ({
    from(table) {
      dbCalls += 1;
      captures.table = table;
      return builder;
    },
  });
  const api = loadTs(path.resolve(APP, "lib/data/source-connections.ts"), {
    "@/lib/supabase/server": { supabaseAdmin },
    "@/lib/variant": { appVariant: () => variant },
  });
  return { api, captures, dbCalls: () => dbCalls };
}

const sources = loadSources();
const row = (id) => sources.SOURCE_ROADMAP.find((entry) => entry.id === id);

const enabledFetch = Object.fromEntries(sources.FETCH_SOURCES.map(({ key }) => [key, true]));

test("enabled no-setup sources appear in the picker", () => {
  const { api } = loadConnections("prod");
  const keys = api.pickerSources({}, enabledFetch).map((source) => source.key);
  assert.equal(row("youtube").setup, "none");
  assert.equal(row("gnews").setup, "none");
  assert.equal(row("web").setup, "none");
  assert.equal(row("google_trends").setup, "none");
  assert.equal(row("wikipedia").setup, "none");
  assert.equal(row("ttads").setup, "none");
  assert.equal(row("youtube").runMode, "inline");
  assert.equal(row("gnews").runMode, "inline");
  assert.equal(row("web").runMode, "inline");
  assert.equal(row("google_trends").runMode, "inline");
  assert.equal(row("wikipedia").runMode, "inline");
  assert.equal(row("ttads").runMode, "playwright");
  assert.deepEqual(keys, ["youtube", "gnews", "web", "ttads", "google_trends", "wikipedia"]);
});

test("session-gated Playwright sources need a connection", () => {
  for (const id of ["tiktok", "fbads"]) {
    assert.equal(row(id).setup, "session");
    assert.equal(row(id).runMode, "playwright");
  }
  const { api } = loadConnections("prod");
  const keys = api.pickerSources({}, enabledFetch).map((source) => source.key);
  for (const id of ["tiktok", "fbads"]) {
    assert.equal(keys.includes(id), false);
  }
  // ttads runs in a public context with no session to report, so it is no-setup.
  assert.equal(row("ttads").setup, "none");
  assert.equal(keys.includes("ttads"), true);
});

test("collector sources stay out of the picker", () => {
  assert.equal(row("gdelt").runMode, "collector");
  const { api } = loadConnections("prod");
  const keys = api.pickerSources({ gdelt: "connected" }, { gdelt: true }).map((source) => source.key);
  assert.equal(keys.includes("gdelt"), false);
});

test("a connected session source enters the picker", () => {
  const { api } = loadConnections("prod");
  assert.deepEqual(
    api.pickerSources({ tiktok: "connected" }, enabledFetch).map((source) => source.key),
    ["youtube", "gnews", "web", "tiktok", "ttads", "google_trends", "wikipedia"],
  );
  const unconnected = api
    .pickerSources({ tiktok: "needs_setup" }, enabledFetch)
    .map((source) => source.key);
  assert.equal(unconnected.includes("tiktok"), false);
});

test("FETCH_SOURCES keeps its existing picker fields", () => {
  assert.deepEqual(
    sources.FETCH_SOURCES.map((source) => source.key),
    ["youtube", "gnews", "web", "tiktok", "fbads", "ttads", "google_trends", "wikipedia"],
  );
  assert.deepEqual(
    sources.FETCH_SOURCES.map((source) => [source.label, source.detail]),
    [
      ["YouTube", "youtube.com/results · stdlib scrape"],
      ["Google News", "news.google.com/rss · RSS"],
      ["Web search", "Agent Reach · Exa web search"],
      ["TikTok", "tiktok.com/search · Playwright"],
      ["FB Ads", "facebook.com/ads/library · Playwright"],
      ["TikTok Ads", "ads.tiktok.com/creativecenter · Playwright"],
      ["Google Trends TH", "trends.google.com/trending/rss · TH RSS"],
      ["Wikipedia TH", "wikimedia.org · TH top pageviews"],
    ],
  );
  assert.equal(sources.FETCH_SOURCES[0].defaultChecked, true);
});

test("getSourceConnections scopes by workspace and selects only source_id,status", async () => {
  const rows = [
    { source_id: "tiktok", status: "connected" },
    { source_id: "fbads", status: "needs_setup" },
    { source_id: "bogus", status: "not-a-status" },
  ];
  const { api, captures, dbCalls } = loadConnections("prod", rows);
  const result = await api.getSourceConnections("ws-42");
  assert.equal(dbCalls(), 1);
  assert.equal(captures.table, "source_connections");
  assert.deepEqual(captures.selects, ["source_id,status"]);
  assert.deepEqual(captures.filters, [{ column: "workspace_id", value: "ws-42" }]);
  assert.deepEqual(result, { tiktok: "connected", fbads: "needs_setup" });
});

test("mockup reader never calls Supabase and returns an empty map", async () => {
  const { api, dbCalls } = loadConnections("mockup", [{ source_id: "tiktok", status: "connected" }]);
  assert.deepEqual(await api.getSourceConnections("ws-42"), {});
  assert.equal(dbCalls(), 0);
});

test("both missing and false settings keep sources out, even when connected", () => {
  const { api } = loadConnections("prod");
  const statuses = { tiktok: "connected", fbads: "connected" };
  assert.deepEqual(api.pickerSources(statuses, {}), []);
  const picker = api.pickerSources(statuses, { youtube: false, tiktok: false, gnews: true });
  assert.deepEqual(picker.map((source) => source.key), ["gnews"]);
});
