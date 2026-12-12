// Prompt hygiene pins for the free-chat LLM prompt: receipt-aligned
// citation numbers (never renumbered), no raw meta phrasing in replies,
// and no repeated greeting once a conversation has started. Source-level
// checks keep these instructions visible next to buildLlmPrompt; the
// behavioural prompt-capture checks live in
// central_citation_and_retrieval.test.cjs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(ROOT, "apps/web/lib/central-rag/free-chat.ts"), "utf8");

test("buildLlmPrompt maps receipt URLs via indexByUrl instead of a cluster counter", () => {
  assert.ok(SRC.includes("indexByUrl"), "verified URLs must map through indexByUrl");
  assert.ok(SRC.includes("index + 1"), "receipt indices are 1-based");
  assert.ok(!SRC.includes("evidenceNumber"), "per-prompt cluster counter must be gone");
  assert.ok(SRC.includes("citationIndices"), "evidence lines are tagged from receipt indices");
});

test("prompt instructs exact bracketed citations, never renumbered, with no meta phrasing", () => {
  for (const phrase of [
    "exact bracketed number(s) shown next to each item",
    "never renumber",
    "ห้ามเปลี่ยนเลข",
    "ในหลักฐานที่ให้มา",
    "in the evidence provided",
  ]) {
    assert.ok(SRC.includes(phrase), `prompt instruction missing: ${phrase}`);
  }
});

test("repeated สวัสดี greeting is omitted only once history exists", () => {
  assert.ok(
    SRC.includes("args.payload.history.length > 0"),
    "greeting instruction must be conditional on existing history",
  );
  assert.ok(SRC.includes('"สวัสดี"'), "greeting instruction names the greeting it suppresses");
});

test("single-domain high-consensus copy and filler stopwords stay pinned", () => {
  assert.ok(SRC.includes("uniqueDomains.size === 1"));
  assert.ok(SRC.includes("ข้อมูลอ้างอิงทางการ — แหล่งข้อมูลระดับสถาบัน"));
  assert.ok(SRC.includes("Official authority source — institutional data"));
  assert.ok(SRC.includes("ฉันทามติสูง — ยืนยันโดยหลายแหล่งอิสระ"));
  for (const token of ["ไทย", "thailand", "ตอนนี้", "ปีนี้", "วันนี้", "สรุป", "วิเคราะห์", "ค่ะ"]) {
    assert.ok(SRC.includes(`"${token}"`), `stopword missing: ${token}`);
  }
  for (const pattern of ["เทรนด์ตอนนี้", "เทรนด์วันนี้", "เทรนด์ล่าสุด", "กระแสวันนี้", "เทรนด์ไทย"]) {
    assert.ok(SRC.includes(`"${pattern}"`), `broad pattern missing: ${pattern}`);
  }
});
