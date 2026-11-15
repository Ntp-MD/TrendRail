// Client summary whitelist parsing; pure module, fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", relativePath);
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

const { parseClientScope } = load("apps/web/lib/data/client-scope-config.ts");

test("no whitelist means no public client view", () => {
  assert.equal(parseClientScope({}), null);
  assert.equal(parseClientScope({ LIVE_CLIENT_KEYWORDS: " , , " }), null);
});

test("whitelist is trimmed, deduplicated and keeps order", () => {
  const scope = parseClientScope({ LIVE_CLIENT_KEYWORDS: "Nvidia, AI Agent ,Nvidia,Local SEO" });
  assert.deepEqual(scope.keywords, ["Nvidia", "AI Agent", "Local SEO"]);
  assert.equal(scope.name, "TrendRail");
  assert.equal(scope.days, 30);
});

test("name and day window can be configured", () => {
  const scope = parseClientScope({
    LIVE_CLIENT_NAME: "ITOPPLUS",
    LIVE_CLIENT_KEYWORDS: "Nvidia",
    LIVE_CLIENT_DAYS: "7",
  });
  assert.equal(scope.name, "ITOPPLUS");
  assert.equal(scope.days, 7);

  const allTime = parseClientScope({ LIVE_CLIENT_KEYWORDS: "Nvidia", LIVE_CLIENT_DAYS: "0" });
  assert.equal(allTime.days, 0);
});

test("invalid day values fall back to the 30-day default", () => {
  assert.equal(
    parseClientScope({ LIVE_CLIENT_KEYWORDS: "Nvidia", LIVE_CLIENT_DAYS: "abc" }).days,
    30,
  );
  assert.equal(
    parseClientScope({ LIVE_CLIENT_KEYWORDS: "Nvidia", LIVE_CLIENT_DAYS: "-3" }).days,
    30,
  );
  assert.equal(
    parseClientScope({ LIVE_CLIENT_KEYWORDS: "Nvidia", LIVE_CLIENT_DAYS: "9999" }).days,
    30,
  );
});
