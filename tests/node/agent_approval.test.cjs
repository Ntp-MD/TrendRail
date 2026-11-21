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
  loaded.require = (id) => {
    if (id === "server-only") return {};
    // Mirror the real owner-bypass semantics; alias imports are not resolvable here.
    if (id === "@/lib/workspaces/permissions") {
      return {
        can: (role, permission, isOwner = false) =>
          isOwner || Boolean(role?.permissions?.includes(permission)),
      };
    }
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { approveForSession, previewPairing } = load("apps/web/lib/agent/approval.ts");

const SESSION = {
  userId: "u1",
  workspaceId: "w1",
  email: "owner@example.test",
  membershipActive: true,
  permissions: ["collect.run"],
  isOwner: false,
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

test("approval action reads the session, not a pasted device id", () => {
  const page = fs.readFileSync(path.join(ROOT, "apps/web/app/join/device/page.tsx"), "utf8");
  const actions = fs.readFileSync(
    path.join(ROOT, "apps/web/app/join/device/actions.ts"),
    "utf8",
  );
  // The action must live at module scope: an inline closure would capture the Supabase
  // store (functions) and Next cannot serialize it for progressive enhancement.
  assert.match(page, /approvePairingAction/);
  assert.doesNotMatch(page, /async function approve\(/);
  assert.match(actions, /"use server"/);
  assert.match(actions, /approveForSession/);
  assert.match(actions, /getVerifiedUser/);
  assert.match(actions, /getWorkspaceContext/);
});

test("pairing preview shows the device label without exposing the secret", async () => {
  const preview = await previewPairing({
    lookup: async (codeHash) =>
      codeHash === "hash-ok" ? { label: "Office PC", workspaceId: "w1" } : null,
    hash: () => "hash-ok",
    session: deps().session,
    code: "12345678",
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.label, "Office PC");
  assert.equal(preview.workspaceId, "w1");
  assert.equal(JSON.stringify(preview).includes("polling"), false);

  const missing = await previewPairing({
    lookup: async () => null,
    hash: () => "hash-missing",
    session: deps().session,
    code: "12345678",
  });
  assert.equal(missing.ok, false);
  assert.match(missing.reason, /invalid_code/);
});

test("approval page copy is translated and renders a preview", () => {
  const page = fs.readFileSync(path.join(ROOT, "apps/web/app/join/device/page.tsx"), "utf8");
  assert.match(page, /<T th=/);
  assert.match(page, /previewPairing/);
  const i18n = fs.readFileSync(path.join(ROOT, "apps/web/lib/i18n.ts"), "utf8");
  for (const [thai, english] of [
    ["เชื่อถือคอมพิวเตอร์เครื่องนี้", "Trust this computer"],
    ["ป้อนรหัสจับคู่ 8 หลัก", "Enter the 8-digit pairing code"],
    ["จับคู่เครื่องนี้", "Pair this device"],
  ]) {
    assert.ok(i18n.includes(thai), `missing Thai source: ${thai}`);
    assert.ok(i18n.includes(english), `missing English mapping: ${english}`);
  }
});

test("a workspace owner is allowed even without a role permission list", async () => {
  const input = deps({ permissions: [], isOwner: true });
  const result = await approveForSession({
    approve: input.approve,
    session: input.session,
    body: { code: "12345678" },
  });
  assert.equal(result.ok, true);
  assert.equal(input.calls.length, 1);

  const preview = await previewPairing({
    lookup: async () => ({ label: "Office PC", workspaceId: "" }),
    hash: () => "hash-ok",
    session: input.session,
    code: "12345678",
  });
  assert.equal(preview.ok, true);
});