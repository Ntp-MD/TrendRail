// Device management: only the device owner or the workspace owner can revoke a pairing.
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

const { revokeDeviceForSession } = load("apps/web/lib/agent/devices.ts");

const SESSION = {
  userId: "u1",
  workspaceId: "w1",
  membershipActive: true,
  isOwner: false,
};

function deps(overrides = {}) {
  const calls = [];
  return {
    calls,
    lookup: async () => ({ id: "d1", ownerUserId: "u2", workspaceId: "w1", ...overrides }),
    revoke: async (id) => calls.push(id),
    session: { ...SESSION },
  };
}

test("workspace owner can revoke a device in their workspace", async () => {
  const input = deps();
  const result = await revokeDeviceForSession({
    lookup: input.lookup,
    revoke: input.revoke,
    session: { ...input.session, isOwner: true },
    deviceId: "d1",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(input.calls, ["d1"]);
});

test("account holder can revoke their own device", async () => {
  const input = deps({ ownerUserId: "u1" });
  const result = await revokeDeviceForSession({
    lookup: input.lookup,
    revoke: input.revoke,
    session: input.session,
    deviceId: "d1",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(input.calls, ["d1"]);
});

test("a member cannot revoke another member's device", async () => {
  const input = deps();
  const result = await revokeDeviceForSession({
    lookup: input.lookup,
    revoke: input.revoke,
    session: input.session,
    deviceId: "d1",
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_allowed");
  assert.equal(input.calls.length, 0);
});

test("foreign workspace and inactive membership fail closed", async () => {
  const foreign = deps({ workspaceId: "w2" });
  assert.equal(
    (
      await revokeDeviceForSession({
        lookup: foreign.lookup,
        revoke: foreign.revoke,
        session: { ...foreign.session, isOwner: true },
        deviceId: "d1",
      })
    ).reason,
    "not_allowed",
  );
  const inactive = deps();
  assert.equal(
    (
      await revokeDeviceForSession({
        lookup: inactive.lookup,
        revoke: inactive.revoke,
        session: { ...inactive.session, isOwner: true, membershipActive: false },
        deviceId: "d1",
      })
    ).reason,
    "no_membership",
  );
});

test("device management UI is bilingual and only posts revoke", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/agent-devices.tsx"),
    "utf8",
  );
  assert.match(src, /revokeDeviceForSession/);
  assert.match(src, /<T th=/);
  assert.doesNotMatch(src, /fetch\(|supabaseAdmin/);
});
