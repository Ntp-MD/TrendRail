// Recent-searches storage for the Overview Search Now form; pure module + fixtures.
const assert = require("node:assert/strict");
const fs = require("fs");
const Module = require("node:module");
const path = require("path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { formatRecentAge, readRecentSearches, recordRecentSearch } = load(
  "apps/web/lib/recent-searches.ts",
);

const KEY = "trendrail-recent-searches";

function memStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

test("readRecentSearches returns [] with no storage or an empty list", () => {
  assert.deepEqual(readRecentSearches(null), []);
  assert.deepEqual(readRecentSearches(memStorage()), []);
});

test("readRecentSearches validates entries and sorts by recency", () => {
  const store = memStorage();
  store.setItem(
    KEY,
    JSON.stringify([
      { keyword: "nvidia", at: "2026-11-01T00:00:00Z" },
      { keyword: "", at: "2026-11-02T00:00:00Z" },
      { keyword: "battery", at: "2026-11-03T00:00:00Z" },
    ]),
  );
  assert.deepEqual(
    readRecentSearches(store).map((row) => row.keyword),
    ["battery", "nvidia"],
  );
});

test("readRecentSearches ignores corrupt stored JSON", () => {
  const store = memStorage();
  store.setItem(KEY, "{not json");
  assert.deepEqual(readRecentSearches(store), []);
});

test("recordRecentSearch moves a duplicate keyword to the top", () => {
  const store = memStorage();
  recordRecentSearch("nvidia", store);
  recordRecentSearch("battery", store);
  recordRecentSearch("nvidia", store);
  assert.deepEqual(
    readRecentSearches(store).map((row) => row.keyword),
    ["nvidia", "battery"],
  );
});

test("recordRecentSearch keeps the list capped at 10 entries", () => {
  const store = memStorage();
  for (let i = 0; i < 12; i++) recordRecentSearch(`kw-${i}`, store);
  assert.equal(readRecentSearches(store).length, 10);
});

test("formatRecentAge renders Thai relative ages", () => {
  const now = Date.parse("2026-11-19T12:00:00Z");
  assert.equal(formatRecentAge(new Date(now - 5 * 60_000).toISOString(), now), "5 นาที");
  assert.equal(formatRecentAge(new Date(now - 3 * 3_600_000).toISOString(), now), "3 ชม.");
  assert.equal(formatRecentAge(new Date(now - 5 * 86_400_000).toISOString(), now), "5 วัน");
  assert.equal(formatRecentAge(new Date(now - 60 * 86_400_000).toISOString(), now), "2 เดือน");
  assert.equal(formatRecentAge(new Date(now - 1_000).toISOString(), now), "1 นาที");
});
