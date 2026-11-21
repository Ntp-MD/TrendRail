// Device management: only the device owner or the workspace owner can pause/resume or revoke.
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

const { revokeDeviceForSession, setDevicePausedForSession } = load(
  "apps/web/lib/agent/devices.ts",
);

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
    lookup: async () => ({
      id: "d1",
      label: "Office PC",
      ownerUserId: "u2",
      workspaceId: "w1",
      paused: false,
      revoked: false,
      lastSeenAt: null,
      appVersion: "",
      sources: [],
      ...overrides,
    }),
    revoke: async (id) => calls.push(id),
    setPaused: async (id, paused) => calls.push(`${id}:${paused}`),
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

test("a revoked device cannot be paused or revoked again", async () => {
  const pause = deps({ revoked: true });
  const pauseResult = await setDevicePausedForSession({
    lookup: pause.lookup,
    setPaused: pause.setPaused,
    session: { ...pause.session, isOwner: true },
    deviceId: "d1",
    paused: true,
  });
  assert.equal(pauseResult.ok, false);
  assert.deepEqual(pause.calls, []);

  const revoke = deps({ revoked: true });
  const revokeResult = await revokeDeviceForSession({
    lookup: revoke.lookup,
    revoke: revoke.revoke,
    session: { ...revoke.session, isOwner: true },
    deviceId: "d1",
  });
  assert.equal(revokeResult.ok, false);
  assert.deepEqual(revoke.calls, []);
});

test("the owning account can pause and resume its own device", async () => {
  const input = deps({ ownerUserId: "u1" });
  const paused = await setDevicePausedForSession({
    lookup: input.lookup,
    setPaused: input.setPaused,
    session: input.session,
    deviceId: "d1",
    paused: true,
  });
  assert.equal(paused.ok, true);
  const resumed = await setDevicePausedForSession({
    lookup: input.lookup,
    setPaused: input.setPaused,
    session: input.session,
    deviceId: "d1",
    paused: false,
  });
  assert.equal(resumed.ok, true);
  assert.deepEqual(input.calls, ["d1:true", "d1:false"]);
});

test("a peer member cannot pause another member's device", async () => {
  const input = deps();
  const result = await setDevicePausedForSession({
    lookup: input.lookup,
    setPaused: input.setPaused,
    session: input.session,
    deviceId: "d1",
    paused: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_allowed");
  assert.equal(input.calls.length, 0);
});

test("pause authority fails closed without membership or a foreign device", async () => {
  const inactive = deps();
  assert.equal(
    (
      await setDevicePausedForSession({
        lookup: inactive.lookup,
        setPaused: inactive.setPaused,
        session: { ...inactive.session, isOwner: true, membershipActive: false },
        deviceId: "d1",
        paused: true,
      })
    ).reason,
    "no_membership",
  );
  const foreign = deps({ workspaceId: "w2" });
  assert.equal(
    (
      await setDevicePausedForSession({
        lookup: foreign.lookup,
        setPaused: foreign.setPaused,
        session: { ...foreign.session, isOwner: true },
        deviceId: "d1",
        paused: true,
      })
    ).reason,
    "not_allowed",
  );
  assert.equal(inactive.calls.length + foreign.calls.length, 0);
});

test("device management UI re-checks sessions and renders pause/resume plus revoke", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/agent-devices.tsx"),
    "utf8",
  );
  const actionSrc = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/settings/device-actions.ts"),
    "utf8",
  );
  // The client component imports server actions; it must never receive function props
  // across the RSC boundary (that threw "Functions cannot be passed directly" before).
  assert.match(src, /setAgentDevicePaused/);
  assert.match(src, /revokeAgentDevice/);
  assert.match(src, /DEVICE_AGENT_DISABLED_COPY/);
  assert.match(src, /enabled && devices\.length/);
  assert.doesNotMatch(src, /setPaused=\{lookup\}|lookup:/);
  assert.doesNotMatch(src, /setDevicePausedForSession|revokeDeviceForSession/);
  // Both actions are server actions routed through the session helpers.
  assert.match(actionSrc, /"use server"/);
  assert.match(actionSrc, /setDevicePausedForSession/);
  assert.match(actionSrc, /revokeDeviceForSession/);
  assert.match(actionSrc, /assertWritable/);
  // Bilingual copy uses the existing T / tr mechanism.
  assert.match(src, /<T th=/);
  assert.match(src, /tr\(lang,/);
  // State, last seen, version and readiness rows are rendered per device.
  assert.match(src, /devicePhase\(/);
  assert.match(src, /เห็นล่าสุด/);
  assert.match(src, /เวอร์ชันแอป/);
  assert.match(src, /ความพร้อมของแหล่งข่าว/);
  assert.match(src, /reasonOf\(/);
  assert.match(src, /sourceLabel\(/);
  // Empty state and disabled notice use the bilingual copy layer.
  assert.match(src, /ยังไม่ได้จับคู่อุปกรณ์/);
  assert.match(src, /DEVICE_AGENT_DISABLED_COPY/);
  assert.doesNotMatch(src, /fetch\(|supabaseAdmin/);
});
