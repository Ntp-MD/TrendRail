// Inbound CSV: heading mapping, provenance preview, duplicate and unmapped reporting.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadTs(filename) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`));
    }
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`));
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const lib = loadTs(path.resolve(__dirname, "..", "..", "apps/web/lib/analysis/csv-import.ts"));

const CSV = [
  "Source URL,Channel,Quoted text,Analyst note,Extra column",
  'https://ads.example/1,facebook,"Weekday lunch set 199 baht"," worth checking","ignored"',
  "https://ads.example/1,tiktok,\u0e40\u0e0b\u0e15\u0e01\u0e25\u0e32\u0e07\u0e27\u0e31\u0e19,duplicate link,",
  ",,No source link,\u0e40\u0e01\u0e47\u0e14\u0e16\u0e48\u0e2d\u0e21\u0e32\u0e14,",
].join("\r\n");

test("preview maps English and Thai headings to provenance fields", () => {
  const result = lib.previewCsvImport(`\uFEFF${CSV}`);
  assert.equal(result.ok, true);
  assert.equal(result.rows.length, 3);
  assert.deepEqual(
    [result.mapping.url, result.mapping.channel, result.mapping.excerpt, result.mapping.note],
    ["Source URL", "Channel", "Quoted text", "Analyst note"],
  );
  assert.equal(result.rows[0].url, "https://ads.example/1");
  assert.equal(result.rows[0].excerpt, "Weekday lunch set 199 baht");
  assert.equal(result.rows[0].note, "worth checking");
});

test("preview reports duplicate URLs and unmapped columns", () => {
  const result = lib.previewCsvImport(`\uFEFF${CSV}`);
  assert.deepEqual(result.duplicates, ["https://ads.example/1"]);
  assert.ok(result.unmapped.includes("Extra column"));
});

test("rows without a source link or quoted text stay as notes, not evidence", () => {
  const result = lib.previewCsvImport(`\uFEFF${CSV}`);
  const usable = result.rows.filter((row) => row.usable);
  assert.equal(usable.length, 2);
  assert.equal(result.rows.filter((row) => !row.usable).length, 1);
  assert.ok(result.rows[2].note.includes("\u0e40\u0e01\u0e47\u0e14"));
});

test("apply produces snapshots and rows only for rows with provenance", () => {
  const result = lib.previewCsvImport(`\uFEFF${CSV}`);
  const applied = lib.applyCsvImport(result);
  assert.equal(applied.snapshots.length, 1);
  assert.equal(applied.rows.length, 1);
  assert.ok(applied.rows.every((row) => row.snapshotId));
  assert.equal(applied.notes.length, 2);
});

test("formula-like text stays literal in the imported excerpt", () => {
  const text = 'URL,Quoted text\nhttps://a.example,"=HYPERLINK(""x"")"';
  const result = lib.previewCsvImport(text);
  assert.equal(result.rows[0].excerpt, '=HYPERLINK("x")');
});

test("a file with no recognizable mapping leaves everything unmapped", () => {
  const result = lib.previewCsvImport("a,b\n1,2");
  assert.equal(result.ok, true);
  assert.equal(result.rows.filter((row) => row.usable).length, 0);
  assert.deepEqual(result.mapping, { url: null, channel: null, excerpt: null, note: null });
});
