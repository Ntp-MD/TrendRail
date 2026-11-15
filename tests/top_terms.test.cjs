// Top-term counting: Thai needs word segmentation, so spaces are not enough. Fixtures only.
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

const { termTrends, topTerms } = load("apps/web/lib/data/top-terms.ts");

test("Thai text is segmented into words, not left as one phrase", () => {
  const terms = topTerms([
    { title: "ร้านค้าออนไลน์ กับ การตลาดดิจิทัล" },
    { title: "ร้านค้าออนไลน์ กับ การตลาดดิจิทัล" },
  ]);
  const words = terms.map(([word]) => word);
  assert.ok(words.length >= 2, `expected several Thai words, got ${JSON.stringify(words)}`);
  assert.ok(!words.includes("ร้านค้าออนไลน์"), "the whole phrase must not be one term");
  assert.ok(!words.includes("กับ"), "Thai stopwords are filtered");
  assert.ok(terms[0][1] >= 2);
});

test("English words keep counting and stopwords stay out", () => {
  const terms = topTerms([
    { title: "Marketing automation for the marketing team" },
    { title: "marketing automation and the team" },
  ]);
  const counts = new Map(terms);
  assert.equal(counts.get("marketing"), 3);
  assert.equal(counts.get("automation"), 2);
  assert.ok(!counts.has("the"));
  assert.ok(!counts.has("and"));
  assert.ok(!counts.has("for"));
});

test("titles win over empty bodies and the limit applies", () => {
  const items = Array.from({ length: 20 }, () => ({ title: "keyword research" }));
  const terms = topTerms(items, 2);
  assert.equal(terms.length, 2);
  assert.equal(terms[0][0], "keyword");
});

test("term trends mark new and rising words against the previous window", () => {
  const current = [{ title: "marketing automation automation" }, { title: "marketing analytics" }];
  const previous = [{ title: "marketing automation plan" }];
  const trends = termTrends(current, previous);
  const byWord = new Map(trends.map((trend) => [trend.word, trend]));

  assert.equal(byWord.get("analytics").status, "new");
  assert.equal(byWord.get("automation").status, "rising");
  assert.equal(byWord.get("marketing").previous, 1);
});

test("empty input returns no terms", () => {
  assert.deepEqual(topTerms([]), []);
  assert.deepEqual(topTerms([{ title: "", body: "" }]), []);
});
