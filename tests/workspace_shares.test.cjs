// Share-link state/keyword rules; pure module, fixtures only.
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

const core = load("apps/web/lib/workspaces/shares-core.ts");
const NOW = Date.parse("2026-11-15T00:00:00Z");

function share(over = {}) {
  return {
    expires_at: new Date(NOW + 7 * 86_400_000).toISOString(),
    revoked_at: null,
    keyword_scope: [],
    allow_downloads: false,
    ...over,
  };
}

test("share state covers valid, expired and revoked", () => {
  assert.equal(core.shareState(share(), NOW), "valid");
  assert.equal(
    core.shareState(share({ expires_at: new Date(NOW - 1).toISOString() }), NOW),
    "expired",
  );
  assert.equal(core.shareState(share({ revoked_at: new Date(NOW).toISOString() }), NOW), "revoked");
});

test("keyword scope is deduped and comma/newline separated", () => {
  assert.deepEqual(core.normalizeKeywordScope("SEO, การตลาด\nSEO ; TikTok Ads,"), [
    "SEO",
    "การตลาด",
    "TikTok Ads",
  ]);
  assert.equal(core.shareKeywordLabel([]), "ทุกคีย์เวิร์ด");
  assert.equal(core.shareKeywordLabel(["SEO"]), "SEO");
});

test("only 3/7/15/30-day expiry and explicit download opt-in", () => {
  assert.equal(core.shareExpiryMs(7, NOW), "2026-11-22T00:00:00.000Z");
  assert.equal(core.shareExpiryMs(14, NOW), null);
  assert.equal(core.canDownloadShare(false), false);
  assert.equal(core.canDownloadShare(true), true);
});
