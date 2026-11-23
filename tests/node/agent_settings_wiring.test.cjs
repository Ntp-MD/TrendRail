// Device management settings wiring: scoped list, focused section, rendered component,
// per-device source readiness, and the pure queue-wait helpers.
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

const { listDevicesForSession, revokeDeviceForSession } = load("apps/web/lib/agent/devices.ts");
const { isSettingsSection } = load("apps/web/lib/settings-section.ts");

const { devicePhase, deviceWaitReason, isDeviceOnline } = load("apps/web/lib/data/jobs.ts", {
  "@/lib/job-feedback": {},
  "server-only": {},
  "@/lib/mock/fixtures": {
    MOCK_JOBS: [],
    MOCK_QUEUED_JOB: {},
    MOCK_STALE_JOB: {},
  },
  "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
  "@/lib/variant": { appVariant: () => "mockup" },
  "@/lib/workspaces/scoped": { activeWorkspaceId: async () => null },
});

const NOW = Date.parse("2026-11-20T12:00:00Z");

function device(overrides = {}) {
  return {
    id: "d1",
    label: "Office PC",
    paused: false,
    revoked: false,
    lastSeenAt: new Date(NOW - 8_000).toISOString(),
    sources: [{ source: "tiktok", state: "ready", reasonCode: "" }],
    ...overrides,
  };
}

test("device list is scoped to the active workspace", async () => {
  const rows = [
    {
      id: "d1",
      label: "Office PC",
      ownerUserId: "u1",
      workspaceId: "w1",
      paused: false,
      revoked: false,
      lastSeenAt: null,
      appVersion: "",
      sources: [],
    },
    {
      id: "d2",
      label: "Other PC",
      ownerUserId: "u1",
      workspaceId: "w2",
      paused: false,
      revoked: false,
      lastSeenAt: null,
      appVersion: "",
      sources: [],
    },
  ];
  const result = await listDevicesForSession({
    list: async () => rows,
    session: { userId: "u1", workspaceId: "w1", membershipActive: true, isOwner: false },
  });
  assert.deepEqual(
    result.map((row) => row.id),
    ["d1"],
  );
});

test("device list fails closed without membership", async () => {
  const result = await listDevicesForSession({
    list: async () => [device()],
    session: { userId: "u1", workspaceId: null, membershipActive: false, isOwner: false },
  });
  assert.deepEqual(result, []);
});

test("devices is a valid focused settings section", () => {
  assert.equal(isSettingsSection("devices"), true);
  assert.equal(isSettingsSection("device"), false);
});

test("settings page renders the device manager in the focused section", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/settings/page.tsx"),
    "utf8",
  );
  assert.match(src, /AgentDevices/);
  assert.match(src, /section === "devices"/);
  assert.match(src, /enabled=\{deviceAgentEnabled\}/);
  assert.match(src, /isDeviceAgentEnabled/);
  assert.match(src, /listDevicesForSession/);
  assert.equal(typeof revokeDeviceForSession, "function");
});

test("settings reads device state and per-device readiness from agent_source_connections", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/settings/page.tsx"),
    "utf8",
  );
  const store = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/device-store.ts"), "utf8");
  // Full verified device row: state, heartbeat, version.
  assert.match(store, /paused/);
  assert.match(store, /revoked_at/);
  assert.match(store, /last_seen_at/);
  assert.match(store, /app_version/);
  // Readiness is device-scoped and never overwrites workspace-wide source_connections.
  assert.match(store, /agent_source_connections/);
  assert.match(store, /reason_code/);
  assert.doesNotMatch(store, /from\("source_connections"\)/);
  // Mockup does not expose the paused device-agent method.
  assert.doesNotMatch(src, /mockAgentDevices/);
  assert.match(src, /isDeviceAgentEnabled/);
  // Pause/resume is wired through server actions imported by the client component.
  assert.doesNotMatch(src, /setPaused=\{setAgentDevicePaused\}/);
  assert.match(src, /listAgentDevices/);
  // Assigned device heartbeat is attached to device jobs for the queue.
  assert.match(src, /deviceWaitReason/);
  assert.match(src, /execution_target === "device"/);
});

test("device manager receives data only, never function props", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/settings/page.tsx"),
    "utf8",
  );
  const usage = src.slice(src.indexOf("<AgentDevices"), src.indexOf("/>", src.indexOf("<AgentDevices")));
  assert.match(usage, /devices=\{devices\}/);
  assert.match(usage, /lang=\{lang\}/);
  assert.doesNotMatch(usage, /lookup=|revoke=|setPaused=|session=/);
  assert.doesNotMatch(
    src,
    /const deviceLookup = async/,
    "function props would throw the RSC serialization error again",
  );
});

test("online state uses the device heartbeat only, with a 60 second window", () => {
  assert.equal(isDeviceOnline(new Date(NOW - 59_000).toISOString(), NOW), true);
  assert.equal(isDeviceOnline(new Date(NOW - 60_000).toISOString(), NOW), true);
  assert.equal(isDeviceOnline(new Date(NOW - 61_000).toISOString(), NOW), false);
  assert.equal(isDeviceOnline(null, NOW), false);
  assert.equal(isDeviceOnline("not-a-date", NOW), false);
});

test("device phase prefers revoked and paused over heartbeat freshness", () => {
  assert.equal(devicePhase(device({ revoked: true }), NOW), "revoked");
  assert.equal(devicePhase(device({ paused: true }), NOW), "paused");
  assert.equal(devicePhase(device(), NOW), "online");
  assert.equal(devicePhase(device({ lastSeenAt: new Date(NOW - 600_000).toISOString() }), NOW), "offline");
});

test("a queued device job waits for its own device, never the owner worker", () => {
  const base = { status: "queued", execution_target: "device" };
  assert.equal(deviceWaitReason({ ...base, device: device() }, NOW), null);
  assert.equal(
    deviceWaitReason(
      { ...base, device: device({ lastSeenAt: new Date(NOW - 120_000).toISOString() }) },
      NOW,
    ),
    "offline",
  );
  assert.equal(deviceWaitReason({ ...base, device: device({ paused: true }) }, NOW), "paused");
  assert.equal(deviceWaitReason({ ...base, device: device({ revoked: true }) }, NOW), "revoked");
  assert.equal(deviceWaitReason({ ...base, device: null }, NOW), "offline");
  assert.equal(
    deviceWaitReason(
      {
        ...base,
        device: device({ sources: [{ source: "tiktok", state: "login_required", reasonCode: "" }] }),
      },
      NOW,
    ),
    "login_required",
  );
  // Server-targeted jobs and finished jobs never report a device wait.
  assert.equal(
    deviceWaitReason({ status: "queued", execution_target: "server", device: null }, NOW),
    null,
  );
  assert.equal(deviceWaitReason({ status: "running", execution_target: "device", device: device() }, NOW), null);
});
