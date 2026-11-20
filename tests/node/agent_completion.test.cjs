// Phase 3 gap: fenced completion. Expired/revoked/duplicate attempts cannot write items.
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

const { completeAttempt } = load("apps/web/lib/agent/completion.ts");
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
    items: [{ url: "https://www.tiktok.com/@u/video/1", title: "One" }],
  };
  return { store, request, run: (req = request, now = T0) => completeAttempt(store, req, now) };
}

test("first completion inserts once and stores a receipt", () => {
  const { store, run } = fixture();
  const result = run();
  assert.equal(result.ok, true);
  assert.equal(store.items.length, 1);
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
  const changed = { ...request, items: [...request.items, { url: "https://www.tiktok.com/@u/video/2", title: "Two" }] };
  const result = run(changed);
  assert.equal(result.ok, false);
  assert.match(result.reason, /conflict/);
  assert.equal(store.items.length, 1);
});

test("cancellation, revoked device and expired lease cannot persist results", () => {
  const cancelled = fixture({}, {});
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
  const { store, request, run } = fixture();
  store.jobs.get(1).attempt_id = "a2";
  assert.match(run().reason, /attempt/);
  assert.equal(store.items.length, 0);
});
