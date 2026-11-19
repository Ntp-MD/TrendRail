// Default language + Thai-source dictionary; pure module.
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

const i18n = load("apps/web/lib/i18n.ts");

test("default language is English and unknown cookie values fall back to English", () => {
  assert.equal(i18n.DEFAULT_LANG, "en");
  assert.equal(i18n.normalizeLang(undefined), "en");
  assert.equal(i18n.normalizeLang("de"), "en");
  assert.equal(i18n.normalizeLang("th"), "th");
  assert.equal(i18n.LANG_COOKIE, "trendrail-lang");
});

test("English translations cover shell copy and Thai keeps the source", () => {
  assert.equal(i18n.tr("en", "ภาพรวม"), "Overview");
  assert.equal(i18n.tr("en", "ตั้งค่า"), "Settings");
  assert.equal(i18n.tr("th", "ภาพรวม"), "ภาพรวม");
  assert.equal(i18n.tr("en", "missing-copy"), "missing-copy");
});

test("worker status copy has a Thai source and an English mapping", () => {
  const strings = [
    "บันทึก worker",
    "สถานะ worker",
    "ออนไลน์",
    "ออฟไลน์",
    "งานล่าสุดที่ worker รับไป",
    "ยังไม่มีงานที่ worker รับไป",
  ];
  for (const source of strings) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
    assert.notEqual(i18n.tr("en", source), source);
    assert.equal(i18n.tr("th", source), source);
  }
});

test("renamed menu copy has a Thai source and an English mapping", () => {
  for (const [source, english] of [
    ["การเชื่อมต่อข้อมูล", "Integrations"],
    ["คิวงาน", "Queue"],
  ]) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
    assert.equal(i18n.tr("en", source), english);
    assert.equal(i18n.tr("th", source), source);
  }
});

test("per-source queue detail copy has Thai sources and English mappings", () => {
  for (const [source, english] of [
    ["ไม่มีข้อมูลแยกตามแหล่งข่าว", "No per-source data recorded for this job"],
    ["กำลังดำเนินการ", "In progress"],
    ["ข้ามแล้ว", "Skipped"],
  ]) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
    assert.equal(i18n.tr("en", source), english);
    assert.equal(i18n.tr("th", source), source);
  }
});

test("dynamic translations replace placeholders", () => {
  assert.equal(
    i18n.trTemplate("en", "{minutes} นาทีที่แล้ว", { minutes: "5" }),
    "5 min ago",
  );
  assert.equal(i18n.trTemplate("th", "{minutes} นาทีที่แล้ว", { minutes: "5" }), "5 นาทีที่แล้ว");
});

test("the fetch source pipeline note has a Thai source and an English mapping", () => {
  const { SOURCE_PIPELINE_NOTE } = load("apps/web/lib/data/sources.ts");
  // The registry string is the Thai source copy, not stale English text.
  assert.match(SOURCE_PIPELINE_NOTE, /\p{Script=Thai}/u);
  assert.ok(Object.hasOwn(i18n.EN, SOURCE_PIPELINE_NOTE), "EN mapping must exist for the note");
  assert.notEqual(i18n.tr("en", SOURCE_PIPELINE_NOTE), SOURCE_PIPELINE_NOTE);
  assert.equal(i18n.tr("th", SOURCE_PIPELINE_NOTE), SOURCE_PIPELINE_NOTE);
});

test("recent-searches summary label has a Thai source and an English mapping", () => {
  const source = "ค้นหาล่าสุด";
  assert.match(source, /\p{Script=Thai}/u);
  assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
  assert.equal(i18n.tr("en", source), "Recent searches");
  assert.equal(i18n.tr("th", source), source);
});

test("integration setup copy has Thai sources and English mappings", () => {
  for (const [source, english] of [
    ["วิธีตั้งค่า", "How to set up"],
    ["เปิดเว็บ provider", "Open provider website"],
    ["รอ collector", "Awaiting collector"],
    ["กำลังรอ worker", "Waiting for worker"],
    ["หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่", "Browser login timed out — please try again."],
    ["ไม่ได้รับสถานะจาก worker — กรุณาลองใหม่", "Worker status unavailable — please try again."],
    ["ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่", "Status message unavailable — please try again."],
  ]) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
    assert.equal(i18n.tr("en", source), english);
    assert.equal(i18n.tr("th", source), source);
  }
});
