// Topbar data-usage bar: formatting and share math. Pure functions only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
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

const { MOCK_USAGE, formatBytes, usageShare } = load("apps/web/lib/data/usage-format.ts");

test("formats bytes into human sizes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(41_800_000), "40 MB");
  assert.equal(formatBytes(2 * 1024 ** 3), "2.0 GB");
});

test("rejects non-finite and negative input", () => {
  assert.equal(formatBytes(Number.NaN), "0 B");
  assert.equal(formatBytes(-5), "0 B");
  assert.equal(usageShare(10, 0), 0);
  assert.equal(usageShare(Number.NaN, 100), 0);
});

test("share is clamped to 0-100", () => {
  assert.equal(usageShare(0, 100), 0);
  assert.equal(usageShare(50, 100), 50);
  assert.equal(usageShare(200, 100), 100);
  assert.equal(usageShare(-10, 100), 0);
});

test("mockup fixture is a sane positive share", () => {
  assert.ok(MOCK_USAGE.bytes > 0 && MOCK_USAGE.total > MOCK_USAGE.bytes);
  const share = usageShare(MOCK_USAGE.bytes, MOCK_USAGE.total);
  assert.ok(share > 0 && share < 100);
});
