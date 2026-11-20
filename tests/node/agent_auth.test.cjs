// Phase 2 fixtures: pairing, durable credentials, token exchange, revocation and scope checks.
// All storage is injected; no Supabase, no network, no browser cookies.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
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

const { createAgentAuth, createMemoryAgentStore } = load("apps/web/lib/agent/auth.ts");
const T0 = Date.parse("2026-11-20T00:00:00.000Z");

function fixture() {
  let time = T0;
  const maps = {
    pairings: new Map(),
    devices: new Map(),
    tokens: new Map(),
    sources: new Map(),
  };
  const auth = createAgentAuth(createMemoryAgentStore(maps), () => time);
  return {
    auth,
    maps,
    advance: (ms) => {
      time += ms;
    },
  };
}

async function paired(scope = { userId: "u1", workspaceId: "w1", deviceId: "d1" }) {
  const { auth, maps, advance } = fixture();
  const pending = await auth.startPairing("Office PC");
  await auth.approvePairing(pending.code, scope);
  const credential = await auth.exchangePairing(pending.pollingSecret);
  return { auth, maps, advance, pending, credential };
}

test("a pairing expires and cannot be approved afterwards", async () => {
  const { auth, advance } = fixture();
  const pending = await auth.startPairing("Office PC");
  advance(601_000);
  await assert.rejects(
    auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" }),
    /expired/,
  );
});

test("approval needs a valid code and binds one user/workspace/device", async () => {
  const { auth } = fixture();
  const pending = await auth.startPairing("Office PC");
  await assert.rejects(
    auth.approvePairing("00000000", { userId: "u1", workspaceId: "w1", deviceId: "d1" }),
    /invalid/,
  );
  const approved = await auth.approvePairing(pending.code, {
    userId: "u1",
    workspaceId: "w1",
    deviceId: "d1",
  });
  assert.equal(approved.userId, "u1");
  assert.equal(approved.workspaceId, "w1");
  await assert.rejects(
    auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" }),
    /invalid/,
  );
});

test("pairing exchange is single-use and returns a durable device credential", async () => {
  const { auth } = fixture();
  const pending = await auth.startPairing("Office PC");
  await auth.approvePairing(pending.code, { userId: "u1", workspaceId: "w1", deviceId: "d1" });
  const first = await auth.exchangePairing(pending.pollingSecret);
  assert.equal(first.deviceId, "d1");
  assert.ok(first.credential.length >= 32);
  assert.ok(first.credentialExpiresAt);
  await assert.rejects(auth.exchangePairing(pending.pollingSecret), /cannot be exchanged/);
});

test("the credential exchanges for a short token that verifies the bound scope", async () => {
  const { auth, credential } = await paired();
  const issued = await auth.exchangeCredential(credential.deviceId, credential.credential);
  assert.ok(issued.token.length >= 32);
  const verified = await auth.verifyToken(issued.token);
  assert.equal(verified.workspaceId, "w1");
  assert.equal(verified.deviceId, "d1");
  await assert.rejects(auth.exchangeCredential("d1", "wrong-credential"), /invalid credential/);
});

test("expired tokens, expired credentials and revoked devices fail closed", async () => {
  const first = await paired();
  const token = await first.auth.exchangeCredential("d1", first.credential.credential);
  first.advance(601_000);
  await assert.rejects(first.auth.verifyToken(token.token), /expired/);
  first.advance(30 * 86_400_000);
  await assert.rejects(
    first.auth.exchangeCredential("d1", first.credential.credential),
    /invalid credential/,
  );

  const second = await paired({ userId: "u1", workspaceId: "w1", deviceId: "d2" });
  const live = await second.auth.exchangeCredential("d2", second.credential.credential);
  await second.auth.revokeDevice("d2");
  await assert.rejects(second.auth.verifyToken(live.token), /revoked/);
  await assert.rejects(
    second.auth.exchangeCredential("d2", second.credential.credential),
    /revoked/,
  );
});

test("no secret is stored in plaintext", async () => {
  const { auth, maps, pending, credential } = await paired();
  const issued = await auth.exchangeCredential("d1", credential.credential);
  const dump = JSON.stringify([
    ...maps.pairings.values(),
    ...maps.devices.values(),
    ...maps.tokens.values(),
  ]);
  assert.equal(dump.includes(pending.code), false);
  assert.equal(dump.includes(pending.pollingSecret), false);
  assert.equal(dump.includes(credential.credential), false);
  assert.equal(dump.includes(issued.token), false);
});

test("the live-token cap revokes only the oldest token", async () => {
  const { auth, credential } = await paired();
  const issued = [];
  for (let index = 0; index < 5; index += 1) {
    issued.push(await auth.exchangeCredential("d1", credential.credential));
  }
  const latest = await auth.verifyToken(issued[issued.length - 1].token);
  assert.equal(latest.deviceId, "d1");
  await assert.rejects(auth.verifyToken(issued[0].token), /revoked/);
});
