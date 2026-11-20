// Route-level regression: the overview must feed the owner's enable flags into the
// Search Now picker, while the mockup branch stays fixture-only (no Supabase).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const PAGE = path.resolve(WEB, "app/live/(shell)/page.tsx");

/** Transpile a local TS module with alias/mock hooks (same pattern as the other fixture tests). */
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
    if (id.startsWith("@/")) return loadTs(path.resolve(WEB, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const connections = loadTs(path.resolve(WEB, "lib/data/source-connections.ts"), {
  "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
  "@/lib/variant": { appVariant: () => "prod" },
});
const fixtures = loadTs(path.resolve(WEB, "lib/mock/previews.ts"));

test("overview page derives the picker enable map from settings in both variants", () => {
  const page = fs.readFileSync(PAGE, "utf8");
  assert.match(page, /getIntegrationSettings\(workspaceId\)/, "prod reads workspace settings");
  assert.match(page, /MOCK_INTEGRATION_SETTINGS/, "mockup uses fixture settings");
  assert.match(page, /pickerSources\(statuses, enabled\)/, "the enable map reaches the picker");
  assert.match(page, /<FetchStrip\s+sources=\{pickerList\}/, "the picker feeds Search Now");
  assert.doesNotMatch(
    page,
    /getIntegrationSettings\(await activeWorkspaceId\(\)\)/,
    "the mockup must not call Supabase",
  );
});

test("a disabled source is absent from the picker's FetchStrip sources", () => {
  const { MOCK_SOURCE_CONNECTIONS, MOCK_INTEGRATION_SETTINGS } = fixtures;
  const enabled = Object.fromEntries(
    MOCK_INTEGRATION_SETTINGS.map((row) => [row.sourceId, row.enabled]),
  );
  const withFixture = connections.pickerSources(MOCK_SOURCE_CONNECTIONS, enabled).map((s) => s.key);
  assert.ok(withFixture.includes("youtube"), "fixture keeps youtube enabled");

  const disabled = { ...enabled, youtube: false };
  const withoutYoutube = connections
    .pickerSources(MOCK_SOURCE_CONNECTIONS, disabled)
    .map((s) => s.key);
  assert.equal(withoutYoutube.includes("youtube"), false, "disabled youtube left the picker");
  assert.ok(withoutYoutube.includes("tiktok"), "unrelated connected sources stay enabled");
  assert.deepEqual(withoutYoutube, ["gnews", "tiktok", "ttads"]);
});
