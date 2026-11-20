// Device management settings wiring: scoped list, focused section, rendered component.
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

const { listDevicesForSession, revokeDeviceForSession } = load("apps/web/lib/agent/devices.ts");
const { isSettingsSection } = load("apps/web/lib/settings-section.ts");

test("device list is scoped to the active workspace", async () => {
  const rows = [
    { id: "d1", label: "Office PC", ownerUserId: "u1", workspaceId: "w1" },
    { id: "d2", label: "Other PC", ownerUserId: "u1", workspaceId: "w2" },
  ];
  const result = await listDevicesForSession({
    list: async () => rows,
    session: { userId: "u1", workspaceId: "w1", membershipActive: true, isOwner: false },
  });
  assert.deepEqual(result.map((row) => row.id), ["d1"]);
});

test("device list fails closed without membership", async () => {
  const result = await listDevicesForSession({
    list: async () => [{ id: "d1", label: "Office PC", ownerUserId: "u1", workspaceId: "w1" }],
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
  assert.match(src, /listDevicesForSession/);
  assert.equal(typeof revokeDeviceForSession, "function");
});
