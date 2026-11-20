// Remaining machine endpoints: heartbeat, claim, renew, complete. Device-scoped only.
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

function makeMachine({ revoked = false, verifyThrows = null } = {}) {
  let completionCalls = 0;
  const jobs = [
    {
      id: 7,
      execution_target: "device",
      device_id: "d1",
      requested_by: "u1",
      workspace_id: "w1",
      status: "queued",
      attempt_id: null,
      lease_until: null,
    },
  ];
  const mocks = {
    "./http": {
      machineJson: (status, body) => ({ status, body, headers: { "Cache-Control": "no-store" } }),
      machineError: (status, code) => ({ status, body: { error: code }, headers: {} }),
    },
    "./auth": {
      createAgentAuth: () => ({
        verifyToken: async () => {
          if (verifyThrows) throw new Error(verifyThrows);
          if (revoked) throw new Error("device revoked");
          return SCOPE;
        },
      }),
    },
    "./completion": {
      completeAttempt: async () => {
        completionCalls += 1;
        return { ok: true, receiptId: "r1", inserted: 1, replay: false };
      },
    },
  };
  const { createMachineHandlers } = load("apps/web/lib/agent/machine.ts", mocks);
  const handlers = createMachineHandlers({
    jobs,
    now: () => T0,
    complete: async () => {
      completionCalls += 1;
      return { ok: true, receiptId: "r1", inserted: 1, replay: false };
    },
  });
  return { handlers, jobs, completionCalls: () => completionCalls };
}

function request(body) {
  return {
    headers: { get: () => "device-token" },
    json: async () => body,
  };
}

test("heartbeat authenticates by device token and fails closed", async () => {
  const ok = makeMachine();
  assert.equal((await ok.handlers.heartbeat(request({}))).status, 200);
  const bad = makeMachine({ verifyThrows: "invalid" });
  assert.equal((await bad.handlers.heartbeat(request({}))).status, 401);
});

test("claim only returns a queued device job for the authenticated scope", async () => {
  const { handlers } = makeMachine();
  const claimed = await handlers.claim(request({}));
  assert.equal(claimed.status, 200);
  assert.equal(claimed.body.job.id, 7);
  assert.ok(typeof claimed.body.job.attempt_id === "string" && claimed.body.job.attempt_id.length > 1);
  const { handlers: foreign } = makeMachine({ verifyThrows: "revoked" });
  assert.equal((await foreign.claim(request({}))).status, 403);
});

test("renew is fenced by attempt and lease", async () => {
  const { handlers, jobs } = makeMachine();
  jobs[0].status = "running";
  jobs[0].attempt_id = "a1";
  jobs[0].lease_until = new Date(T0 + 120_000).toISOString();
  const renewed = await handlers.renew(request({ attemptId: "a1" }));
  assert.equal(renewed.status, 200);
  const stale = await handlers.renew(request({ attemptId: "a0" }));
  assert.equal(stale.status, 409);
});

test("complete verifies the token then delegates to fenced completion", async () => {
  const machine = makeMachine();
  const result = await machine.handlers.complete(
    request({ attemptId: "a1", receiptId: "r1", items: [] }),
  );
  assert.equal(result.status, 200);
  assert.equal(machine.completionCalls(), 1);
  const revoked = makeMachine({ revoked: true });
  assert.equal((await revoked.handlers.complete(request({}))).status, 403);
  assert.equal(revoked.completionCalls(), 0);
});
