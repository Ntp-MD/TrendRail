// Fenced completion and source-specific payload validation. Fences: expired, revoked,
// duplicate and superseded attempts cannot write items; the source decides allowed URLs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath, mocks = {}) {
  const filename = path.join(ROOT, relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  const moduleRequire = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { completeAttempt, normalizeCompletionItems, normalizeReceiptId } = load(
  "apps/web/lib/agent/completion.ts",
);
const T0 = Date.parse("2026-11-20T00:00:00.000Z");

function fixture(overrides = {}) {
  const job = {
    id: 1,
    execution_target: "device",
    device_id: "d1",
    requested_by: "u1",
    workspace_id: "w1",
    status: "running",
    attempt_id: "a1",
    lease_until: new Date(T0 + 120_000).toISOString(),
    cancel_requested: false,
    ...overrides,
  };
  const store = {
    jobs: new Map([[job.id, job]]),
    devices: new Map([["d1", { id: "d1", revoked: false }]]),
    receipts: new Map(),
    items: [],
  };
  const request = {
    jobId: 1,
    attemptId: "a1",
    deviceId: "d1",
    receiptId: "r1",
    source: "tiktok",
    items: [{ url: "https://www.tiktok.com/@u/video/1", title: "One" }],
  };
  return { store, request, run: (req = request, now = T0) => completeAttempt(store, req, now) };
}

test("first completion inserts once with the job's source", () => {
  const { store, run } = fixture();
  const result = run();
  assert.equal(result.ok, true);
  assert.equal(store.items.length, 1);
  assert.equal(store.items[0].source, "tiktok");
  assert.equal(store.jobs.get(1).status, "done");
  assert.ok(store.receipts.has("r1"));
});

test("a replay with the same receipt and payload returns the stored receipt without writing", () => {
  const { store, run } = fixture();
  const first = run();
  const second = run();
  assert.equal(second.ok, true);
  assert.equal(second.receiptId, first.receiptId);
  assert.equal(store.items.length, 1);
});

test("a changed payload for the same receipt is a conflict and writes nothing", () => {
  const { store, request, run } = fixture();
  run();
  const changed = {
    ...request,
    items: [...request.items, { url: "https://www.tiktok.com/@u/video/2", title: "Two" }],
  };
  const result = run(changed);
  assert.equal(result.ok, false);
  assert.match(result.reason, /conflict/);
  assert.equal(store.items.length, 1);
});

test("cancellation, revoked device and expired lease cannot persist results", () => {
  const cancelled = fixture();
  cancelled.store.jobs.get(1).cancel_requested = true;
  assert.match(cancelled.run().reason, /cancelled/);
  assert.equal(cancelled.store.items.length, 0);

  const revoked = fixture();
  revoked.store.devices.get("d1").revoked = true;
  assert.match(revoked.run().reason, /revoked/);
  assert.equal(revoked.store.items.length, 0);

  const expired = fixture();
  assert.match(expired.run(expired.request, T0 + 121_000).reason, /lease/);
  assert.equal(expired.store.items.length, 0);
});

test("a superseded attempt cannot complete an older job", () => {
  const { store, run } = fixture();
  store.jobs.get(1).attempt_id = "a2";
  assert.match(run().reason, /attempt/);
  assert.equal(store.items.length, 0);
});

test("normalization accepts each browser source's own URLs only", () => {
  const tiktok = normalizeCompletionItems("tiktok", [
    { url: "https://www.tiktok.com/@u/video/1", title: "One" },
  ]);
  assert.equal(tiktok.ok, true);

  const fbads = normalizeCompletionItems("fbads", [
    { url: "https://www.facebook.com/ads/library/?id=123", title: "Ad" },
  ]);
  assert.equal(fbads.ok, true);

  const ttads = normalizeCompletionItems("ttads", [
    {
      url: "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en/detail/1",
      title: "Ad",
    },
  ]);
  assert.equal(ttads.ok, true);

  const mismatch = normalizeCompletionItems("ttads", [
    { url: "https://www.tiktok.com/@u/video/1", title: "Wrong source" },
  ]);
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, "invalid_item");

  assert.equal(normalizeCompletionItems("youtube", []).ok, false);
  assert.equal(normalizeCompletionItems("tiktok", "nope").ok, false);
});

test("normalization bounds fields, rejects executable text and dedupes urls", () => {
  const normalized = normalizeCompletionItems("tiktok", [
    { url: "https://www.tiktok.com/@u/video/1", title: "One", body: "x".repeat(5000) },
    { url: "https://www.tiktok.com/@u/video/1", title: "Duplicate" },
    {
      url: "https://www.tiktok.com/@u/video/2",
      title: "Two",
      views: 12,
      metric: "views",
      published: "2026-11-20T00:00:00.000Z",
    },
  ]);
  assert.equal(normalized.ok, true);
  assert.equal(normalized.items.length, 2);
  assert.equal(normalized.items[0].body.length, 2000);
  assert.equal(normalized.items[1].views, 12);
  assert.equal(normalized.items[1].published, "2026-11-20T00:00:00.000Z");

  const executable = normalizeCompletionItems("tiktok", [
    { url: "https://www.tiktok.com/@u/video/3", title: "<script>alert(1)</script>" },
  ]);
  assert.equal(executable.ok, false);
  assert.equal(
    normalizeCompletionItems("tiktok", [{ url: "http://www.tiktok.com/@u/video/4", title: "x" }]).ok,
    false,
  );
});

test("receipt identifiers are bounded opaque tokens", () => {
  assert.equal(normalizeReceiptId("receipt-1"), "receipt-1");
  assert.equal(normalizeReceiptId("bad receipt"), null);
  assert.equal(normalizeReceiptId(""), null);
  assert.equal(normalizeReceiptId("x".repeat(200)), null);
  assert.equal(normalizeReceiptId(12), null);
});
