// Machine endpoints: heartbeat, claim, renew, complete and source readiness. Device-scoped only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath, mocks) {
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

const T0 = Date.parse("2026-11-20T00:00:00.000Z");
const SCOPE = { deviceId: "d1", userId: "u1", workspaceId: "w1" };
const SOURCE_READY = "/api/agent/v1/source-ready";

function jobRow(overrides = {}) {
  return {
    id: 7,
    execution_target: "device",
    device_id: "d1",
    requested_by: "u1",
    workspace_id: "w1",
    status: "queued",
    attempt_id: null,
    lease_until: null,
    cancel_requested: false,
    payload: { q: "lunch", sources: ["tiktok"], mode: "public", max_age_days: 30 },
    ...overrides,
  };
}

function machine({
  verifyError = null,
  device = { id: "d1", paused: false, revoked: false },
  queued = jobRow(),
  running = jobRow({
    status: "running",
    attempt_id: "a1",
    lease_until: new Date(T0 + 120_000).toISOString(),
  }),
  completeResult = { ok: true, receiptId: "r1", inserted: 1, replay: false },
} = {}) {
  const calls = { complete: 0, claim: [], source: [], heartbeat: 0, recovered: 0, cancelAck: 0 };
  const auth = {
    verifyToken: async () => {
      if (verifyError) throw new Error(verifyError);
      return SCOPE;
    },
  };
  const store = {
    heartbeat: async () => {
      calls.heartbeat += 1;
      return { paused: Boolean(device.paused), revoked: Boolean(device.revoked) };
    },
    getDevice: async () => (device ? { ...device } : null),
    setSourceState: async (deviceId, source, state, reason) => {
      calls.source.push({ deviceId, source, state, reason });
      return true;
    },
  };
  const jobStore = {
    findQueued: async () => queued,
    findRunning: async (_scope, attemptId) =>
      attemptId === running?.attempt_id ? running : null,
    findAttempt: async (_scope, attemptId) =>
      attemptId === running?.attempt_id ? running : null,
    recoverExpired: async () => {
      calls.recovered += 1;
      return 0;
    },
    cancelAck: async () => {
      calls.cancelAck += 1;
      return true;
    },
    claim: async (jobId, _scope, attemptId, leaseUntil) => {
      calls.claim.push({ jobId, attemptId, leaseUntil });
      return {
        ...queued,
        status: "running",
        attempt_id: attemptId,
        lease_until: leaseUntil,
      };
    },
    renew: async () => ({
      ...running,
      lease_until: new Date(T0 + 240_000).toISOString(),
      cancel_requested: true,
    }),
  };
  const mocks = {
    "./http": {
      machineJson: (status, body) => ({ status, body, headers: { "Cache-Control": "no-store" } }),
      machineError: (status, code) => ({ status, body: { error: code }, headers: {} }),
    },
    "./auth": { createAgentAuth: () => auth },
    "./completion": load("apps/web/lib/agent/completion.ts", {}),
    "./source-state": load("apps/web/lib/agent/source-state.ts", {}),
  };
  const { createMachineHandlers } = load("apps/web/lib/agent/machine.ts", mocks);
  const handlers = createMachineHandlers({
    authStore: store,
    jobStore,
    now: () => T0,
    complete: async (request) => {
      calls.complete += 1;
      calls.lastComplete = request;
      return completeResult;
    },
  });
  return { handlers, calls, device };
}

function request(body, token = "device-token") {
  return {
    headers: { get: () => token },
    json: async () => body,
  };
}

test("heartbeat authenticates by device token and reports pause state", async () => {
  const ok = machine();
  const response = await ok.handlers.heartbeat(request({ appVersion: "1.0.0" }));
  assert.equal(response.status, 200);
  assert.equal(response.body.paused, false);
  assert.equal(response.body.protocolVersion, 1);

  const paused = machine({ device: { id: "d1", paused: true, revoked: false } });
  assert.equal((await paused.handlers.heartbeat(request({}))).body.paused, true);

  const invalid = machine({ verifyError: "invalid device token" });
  assert.equal((await invalid.handlers.heartbeat(request({}))).status, 401);
  const revoked = machine({ verifyError: "device revoked" });
  assert.equal((await revoked.handlers.heartbeat(request({}))).status, 403);
});

test("claim yields a bounded envelope for a queued device job", async () => {
  const result = machine();
  const claimed = await result.handlers.claim(request({}));
  assert.equal(claimed.status, 200);
  assert.deepEqual(claimed.body.job, {
    protocolVersion: 1,
    jobId: 7,
    attemptId: result.calls.claim[0].attemptId,
    leaseUntil: result.calls.claim[0].leaseUntil,
    source: "tiktok",
    keyword: "lunch",
    mode: "public",
    maxAgeDays: 30,
    maxRecords: 100,
    deadlineSeconds: 300,
  });
  assert.equal(claimed.body.job.attemptId, result.calls.claim[0].attemptId);
  assert.equal(result.calls.recovered, 1);
});

test("claim has no work when paused or empty, and rejects unknown sources", async () => {
  const paused = machine({ device: { id: "d1", paused: true, revoked: false } });
  assert.equal((await paused.handlers.claim(request({}))).status, 204);
  const empty = machine({ queued: null });
  assert.equal((await empty.handlers.claim(request({}))).status, 204);
  const foreign = machine({ queued: jobRow({ payload: { q: "x", sources: ["youtube"] } }) });
  assert.equal((await foreign.handlers.claim(request({}))).status, 422);
});

test("renew is fenced by attempt and reports cancellation", async () => {
  const result = machine();
  const renewed = await result.handlers.renew(request({ jobId: 7, attemptId: "a1", progress: 5 }));
  assert.equal(renewed.status, 200);
  assert.equal(renewed.body.cancelRequested, true);

  const stale = await result.handlers.renew(request({ jobId: 7, attemptId: "a0" }));
  assert.equal(stale.status, 409);

  const expired = machine({
    running: jobRow({
      status: "running",
      attempt_id: "a1",
      lease_until: new Date(T0 - 1_000).toISOString(),
    }),
  });
  assert.equal((await expired.handlers.renew(request({ jobId: 7, attemptId: "a1" }))).status, 409);
});

test("complete validates bounded source-specific items then delegates", async () => {
  const result = machine();
  const body = {
    jobId: 7,
    attemptId: "a1",
    receiptId: "receipt-1",
    items: [{ url: "https://www.tiktok.com/@u/video/1", title: "One", views: 10, metric: "views" }],
  };
  const done = await result.handlers.complete(request(body));
  assert.equal(done.status, 200);
  assert.equal(result.calls.complete, 1);
  assert.equal(result.calls.lastComplete.source, "tiktok");
  assert.equal(result.calls.lastComplete.items[0].url, "https://www.tiktok.com/@u/video/1");
  assert.equal(result.calls.lastComplete.items[0].views, 10);

  const wrongSource = await result.handlers.complete(
    request({ ...body, items: [{ url: "https://example.com/a", title: "x" }] }),
  );
  assert.equal(wrongSource.status, 422);
  assert.equal(result.calls.complete, 1);

  const oversized = await result.handlers.complete(
    request({
      ...body,
      receiptId: "receipt-2",
      items: [{ url: "https://www.tiktok.com/@u/video/2", title: "x".repeat(1_048_576) }],
    }),
  );
  assert.equal(oversized.status, 413);

  const revoked = machine({ verifyError: "device revoked" });
  assert.equal((await revoked.handlers.complete(request(body))).status, 403);
  assert.equal(revoked.calls.complete, 0);
});

test("cancel acknowledgement terminalizes only the fenced attempt", async () => {
  const result = machine();
  const acked = await result.handlers.cancelAck(request({ jobId: 7, attemptId: "a1" }));
  assert.equal(acked.status, 200);
  assert.equal(result.calls.cancelAck, 1);
  const invalid = await result.handlers.cancelAck(request({ jobId: 7 }));
  assert.equal(invalid.status, 422);
});

test("claim recovers this device's expired attempts before looking for work", async () => {
  const result = machine({ queued: null });
  const response = await result.handlers.claim(request({}));
  assert.equal(response.status, 204);
  assert.equal(result.calls.recovered, 1);
});
test("source readiness accepts the shared vocabulary and rejects anything else", async () => {
  const result = machine();
  const stored = await result.handlers.sourceReady(
    request({ source: "tiktok", state: "login_required", reasonCode: "session_expired" }),
  );
  assert.equal(stored.status, 200);
  assert.equal(result.calls.source.length, 1);
  assert.equal(result.calls.source[0].state, "login_required");
  assert.equal(result.calls.source[0].reason, "session_expired");

  const badState = await result.handlers.sourceReady(
    request({ source: "tiktok", state: "exploded" }),
  );
  assert.equal(badState.status, 422);
  const badSource = await result.handlers.sourceReady(
    request({ source: "youtube", state: "ready" }),
  );
  assert.equal(badSource.status, 422);
});

test("machine protocol exports the source-ready path used by the proxy", () => {
  const proxy = fs.readFileSync(path.join(ROOT, "apps/web/proxy.ts"), "utf8");
  assert.ok(proxy.includes(SOURCE_READY));
  const spec = JSON.parse(
    fs.readFileSync(path.join(ROOT, "backend/device_agent/protocol.json"), "utf8"),
  );
  assert.equal(spec.api.source_ready, SOURCE_READY);
});
