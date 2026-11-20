// Browser approval flow: the verified session decides user/workspace, never the form body.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath) {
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
  loaded.require = (id) => (id === "server-only" ? {} : moduleRequire(id));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { approveForSession } = load("apps/web/lib/agent/approval.ts");

const SESSION = {
  userId: "u1",
  workspaceId: "w1",
  email: "owner@example.test",
  membershipActive: true,
  permissions: ["collect.run"],
};

function deps(overrides = {}) {
  const calls = [];
  return {
    calls,
    approve: async (code, scope) => {
      calls.push({ code, scope });
      return scope;
    },
    session: { ...SESSION, ...overrides },
  };
}

test("approval binds the pairing to the verified session and a server-generated device id", async () => {
  const input = deps();
  const result = await approveForSession({
    approve: input.approve,
    session: input.session,
    body: { code: "12345678", workspaceId: "attacker-ws", deviceId: "attacker-device" },
  });
  assert.equal(result.ok, true);
  assert.equal(result.scope.userId, "u1");
  assert.equal(result.scope.workspaceId, "w1");
  assert.notEqual(result.scope.deviceId, "attacker-device");
  assert.equal(input.calls[0].code, "12345678");
});

test("approval fails closed without active membership or collect.run", async () => {
  const noMembership = deps({ membershipActive: false });
  const denied = await approveForSession({
    approve: noMembership.approve,
    session: noMembership.session,
    body: { code: "12345678" },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, "no_membership");
  assert.equal(noMembership.calls.length, 0);

  const noPermission = deps({ permissions: ["items.manage"] });
  const forbidden = await approveForSession({
    approve: noPermission.approve,
    session: noPermission.session,
    body: { code: "12345678" },
  });
  assert.equal(forbidden.reason, "permission_denied");
  assert.equal(noPermission.calls.length, 0);
});

test("a wrong code is reported without leaking the secret", async () => {
  const input = deps();
  const failing = {
    ...input,
    approve: async () => {
      throw new Error("invalid pairing code");
    },
  };
  const result = await approveForSession({
    approve: failing.approve,
    session: failing.session,
    body: { code: "00000000" },
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /invalid_code/);
});

test("approval page action reads session, not a pasted device id", () => {
  const page = fs.readFileSync(path.join(ROOT, "apps/web/app/join/device/page.tsx"), "utf8");
  assert.match(page, /approveForSession/);
  assert.match(page, /getVerifiedUser/);
  assert.match(page, /getWorkspaceContext/);
});
