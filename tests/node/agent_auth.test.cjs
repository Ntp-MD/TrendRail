// Phase 2 fixtures: pairing, token exchange, revocation, and scope checks for the device agent.
// All storage is injected; no Supabase, no network, no browser cookies.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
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

function fixture() {
  let time = T0;
  const store = { pairings: new Map(), devices: new Map(), tokens: new Map() };
  const auth = load("apps/web/lib/agent/auth.ts").createAgentAuth(store, () => time);
  return { auth, store, advance: (ms) => (time += ms) };
}

test("a pairing expires and cannot be approved afterwards", async () => {
  const { auth, advance } = fixture();
  const pending = auth.startPairing("Office PC");
  advance(601_000);
  assert.throws(() => auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1" }), /expired/);
});

test("approval needs a valid code and binds one user/workspace/device", async () => {
  const { auth } = fixture();
  const pending = auth.startPairing("Office PC");
  assert.throws(() => auth.approvePairing("00000000", { userId: "u1", workspaceId: "w1" }), /invalid/);
  const approved = auth.approvePairing(pending.code, {
    userId: "u1",
    workspaceId: "w1",
    deviceId: "d1",
  });
  assert.equal(approved.userId, "u1");
  assert.equal(approved.workspaceId, "w1");
  assert.throws(
    () => auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" }),
    /consumed/
  );
});

test("token exchange is single-use and verifies the bound scope", async () => {
  const { auth } = fixture();
  const pending = auth.startPairing("Office PC");
  auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" });
  const first = auth.exchangeToken(pending.pollingSecret);
  assert.equal(first.token.length >= 32, true);
  assert.throws(() => auth.exchangeToken(pending.pollingSecret), /consumed/);
  const verified = auth.verifyToken(first.token);
  assert.equal(verified.workspaceId, "w1");
  assert.equal(verified.deviceId, "d1");
});

test("expired and revoked tokens fail closed", async () => {
  const { auth, advance } = fixture();
  const pending = auth.startPairing("Office PC");
  auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" });
  const first = auth.exchangeToken(pending.pollingSecret);
  auth.revokeDevice("d1");
  assert.throws(() => auth.verifyToken(first.token), /revoked/);

  const next = auth.startPairing("Desk PC");
  auth.approvePairing(next.code, { userId: "u1", workspaceId: "w1", deviceId: "d2" });
  const second = auth.exchangeToken(next.pollingSecret);
  advance(601_000);
  assert.throws(() => auth.verifyToken(second.token), /expired/);
});

test("no secret is stored in plaintext", async () => {
  const { auth, store } = fixture();
  const pending = auth.startPairing("Office PC");
  auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" });
  const issued = auth.exchangeToken(pending.pollingSecret);
  const dump = JSON.stringify([...store.pairings.values(), ...store.tokens.values()]);
  assert.equal(dump.includes(pending.code), false);
  assert.equal(dump.includes(pending.pollingSecret), false);
  assert.equal(dump.includes(issued.token), false);
});
