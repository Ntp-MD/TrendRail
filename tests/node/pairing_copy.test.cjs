// Pairing error copy and device-aware queue labels stay bilingual and code-free.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const copy = loadTsModule(path.join(ROOT, "apps/web/lib/agent/pairing-copy.ts"));
const i18n = loadTsModule(path.join(ROOT, "apps/web/lib/i18n.ts"));
const feedback = loadTsModule(path.join(ROOT, "apps/web/lib/job-feedback.ts"), {
  "@/lib/i18n": i18n,
  "@/lib/data/sources": loadTsModule(path.join(ROOT, "apps/web/lib/data/sources.ts")),
});

test("pairing errors map to sentences instead of raw codes", () => {
  for (const code of [
    "read_only",
    "no_membership",
    "permission_denied",
    "invalid_code",
    "invalid_pairing_request",
    "session",
  ]) {
    const message = copy.pairingErrorCopy(code);
    assert.notEqual(message, code);
    assert.equal(/_/.test(message), false, `${code} leaked a raw code`);
    // Each message must be translated for English viewers.
    assert.notEqual(i18n.tr("en", message), message, `${code} is missing an English mapping`);
  }
  assert.equal(copy.pairingErrorCopy("SOMETHING_NEW"), copy.PAIRING_FALLBACK_COPY);
  assert.equal(copy.pairingErrorCopy("READ_ONLY"), copy.pairingErrorCopy("read_only"));
});

test("queued device jobs are waiting for a device, not a worker", () => {
  assert.equal(feedback.isWaitingForDevice({ status: "queued", execution_target: "device" }), true);
  assert.equal(feedback.isWaitingForDevice({ status: "queued", execution_target: "server" }), false);
  assert.equal(feedback.isWaitingForDevice({ status: "running", execution_target: "device" }), false);
  assert.equal(feedback.isWaitingForDevice({ status: "queued", execution_target: undefined }), false);

  const device = i18n.tr("en", "รออุปกรณ์");
  assert.equal(device, "Waiting for device");
  const hint = i18n.tr("en", "งานนี้จะเริ่มเมื่ออุปกรณ์ออนไลน์ — เปิดแอป TrendRail Agent ไว้");
  assert.notEqual(hint, "งานนี้จะเริ่มเมื่ออุปกรณ์ออนไลน์ — เปิดแอป TrendRail Agent ไว้");
});
