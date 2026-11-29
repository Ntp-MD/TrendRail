const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative) {
  const filename = path.join(WEB, relative);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)));
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)));
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const types = loadTs("lib/rail/knowledge-types.ts");
const chunks = loadTs("lib/rail/knowledge-chunks.ts");
const lexical = loadTs("lib/rail/knowledge-lexical.ts");

test("evidence IDs use stable source-class prefixes", () => {
  assert.equal(types.railEvidenceId("product", "overview"), "K:overview");
  assert.equal(types.railEvidenceId("workspace", "item-123"), "W:item-123");
  assert.equal(types.railEvidenceId("web", "https://example.com/a"), "B:https://example.com/a");
  assert.equal(types.railEvidenceId("memory", "summary-1"), "M:summary-1");
});

test("chunkRailText preserves Thai and English order within hard bounds", () => {
  assert.deepEqual(chunks.chunkRailText({ text: "   " }), []);
  const text =
    "TrendRail collects evidence from social and news sources. ".repeat(80) +
    "เรดาร์ช่วยตรวจสอบโปรโมชั่นและเปรียบเทียบข้อมูลก่อนตัดสินใจ. ".repeat(40);
  const result = chunks.chunkRailText({ text, title: "Collection guide" });
  assert.ok(result.length > 1);
  assert.ok(result.every((chunk) => chunk.text.length <= 1400));
  assert.ok(result.every((chunk) => chunk.metadata.title === "Collection guide"));
  assert.deepEqual(
    result.map((chunk) => chunk.index),
    result.map((_, index) => index),
  );
  assert.ok(result[0].text.startsWith("TrendRail collects evidence"));
  assert.ok(result.at(-1).text.includes("เรดาร์ช่วยตรวจสอบโปรโมชั่น"));
});

test("chunkRailText bounds overlap and respects custom limits", () => {
  const text = "One short sentence. Another short sentence. A third sentence.";
  const result = chunks.chunkRailText({
    text,
    targetChars: 20,
    maxChars: 28,
    overlapChars: 5,
  });
  assert.ok(result.length > 1);
  assert.ok(result.every((chunk) => chunk.text.length <= 28));
  for (let index = 1; index < result.length; index += 1) {
    const previous = result[index - 1].text;
    const current = result[index].text;
    const overlap = current
      .split("")
      .filter((character, characterIndex) => previous.endsWith(current.slice(0, characterIndex + 1)))
      .length;
    assert.ok(overlap <= 5);
  }
});

test("lexicalScore ranks title matches above body-only matches", () => {
  const title = lexical.lexicalScore({ query: "price monitor", title: "Price monitor", content: "" });
  const body = lexical.lexicalScore({
    query: "price monitor",
    title: "Feature guide",
    content: "The price monitor watches selected menu prices.",
  });
  assert.equal(title, 1);
  assert.ok(body > 0 && body < title);
});

test("lexicalScore supports Thai substrings and rejects empty or stopword queries", () => {
  const thai = lexical.lexicalScore({
    query: "โปรโมชั่น",
    title: "คู่มือร้านอาหาร",
    content: "ตรวจสอบโปรโมชั่นและราคาเมนูก่อนเปรียบเทียบ",
  });
  assert.ok(thai > 0 && thai <= 1);
  assert.equal(lexical.lexicalScore({ query: "", title: "Anything", content: "Anything" }), 0);
  assert.equal(lexical.lexicalScore({ query: "the and", title: "Anything", content: "Anything" }), 0);
  assert.equal(
    lexical.lexicalScore({ query: "astronomy", title: "Price monitor", content: "Menu prices" }),
    0,
  );
});
