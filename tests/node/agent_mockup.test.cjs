// Phase 5: offline device states and bilingual copy for the agent UI.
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

const NOW = Date.parse("2026-11-20T12:00:00Z");

test("mockup agent fixtures cover offline, unpaired, login-required, paused and expired states", () => {
  const { MOCK_AGENT_STATES } = load("apps/web/lib/mock/agent-fixtures.ts");
  const states = MOCK_AGENT_STATES.map((row) => row.state);
  for (const expected of [
    "online",
    "offline",
    "unpaired",
    "needs_login",
    "paused",
    "expired_attempt",
  ]) {
    assert.ok(states.includes(expected), `missing ${expected}`);
  }
  assert.equal(new Set(states).size, states.length, "states must be distinct");
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/mock/agent-fixtures.ts"), "utf8");
  assert.equal(/supabase|fetch\(/.test(src), false, "mockup must stay offline");
});

test("mockup device fixtures expose online, offline, needs-login, paused and revoked rows", () => {
  const { mockAgentDevices, MOCK_AGENT_DEVICE_IDS } = load(
    "apps/web/lib/mock/agent-fixtures.ts",
  );
  const devices = mockAgentDevices(NOW);
  assert.equal(devices.length, 5);
  const byId = new Map(devices.map((device) => [device.id, device]));

  const online = byId.get(MOCK_AGENT_DEVICE_IDS.online);
  assert.ok(online, "missing online device");
  assert.equal(online.paused, false);
  assert.equal(online.revoked, false);
  assert.ok(NOW - Date.parse(online.lastSeenAt) <= 60_000, "online row keeps a fresh heartbeat");
  assert.ok(online.sources.some((source) => source.state === "ready"));

  const offline = byId.get(MOCK_AGENT_DEVICE_IDS.offline);
  assert.ok(offline, "missing offline device");
  assert.ok(NOW - Date.parse(offline.lastSeenAt) > 60_000, "offline row is stale");

  const needsLogin = byId.get(MOCK_AGENT_DEVICE_IDS.needsLogin);
  assert.ok(needsLogin, "missing needs-login device");
  assert.ok(needsLogin.sources.some((source) => source.state === "login_required"));

  const paused = byId.get(MOCK_AGENT_DEVICE_IDS.paused);
  assert.equal(paused.paused, true);

  const revoked = byId.get(MOCK_AGENT_DEVICE_IDS.revoked);
  assert.equal(revoked.revoked, true);

  // Every row is local preview data for one fixture workspace/user.
  assert.equal(new Set(devices.map((device) => device.workspaceId)).size, 1);
  assert.equal(new Set(devices.map((device) => device.ownerUserId)).size, 1);
});

test("mockup queue fixtures preview waiting, running and completed device jobs offline", () => {
  const agentFixtures = load("apps/web/lib/mock/agent-fixtures.ts");
  const previews = load("apps/web/lib/mock/previews.ts");
  const { MOCK_AGENT_DEVICE_IDS } = agentFixtures;
  const fixtures = load("apps/web/lib/mock/fixtures.ts", {
    "./agent-fixtures": agentFixtures,
    "./previews": previews,
  });
  const deviceIds = Object.values(MOCK_AGENT_DEVICE_IDS);
  const jobs = fixtures.MOCK_DEVICE_JOBS;
  assert.equal(jobs.length, 4);
  for (const job of jobs) {
    assert.equal(job.execution_target, "device");
    assert.ok(deviceIds.includes(job.device_id), `foreign device id: ${job.device_id}`);
    assert.ok(job.payload && job.payload.sources.length === 1, "device jobs carry one source");
  }
  assert.equal(fixtures.MOCK_DEVICE_OFFLINE_JOB.status, "queued");
  assert.equal(fixtures.MOCK_DEVICE_OFFLINE_JOB.error_reason, "attempt_expired");
  assert.equal(fixtures.MOCK_DEVICE_PAUSED_JOB.status, "queued");
  assert.equal(fixtures.MOCK_DEVICE_RUNNING_JOB.status, "running");
  assert.equal(fixtures.MOCK_DEVICE_DONE_JOB.status, "done");
  // Mockup fixtures stay offline.
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/mock/fixtures.ts"), "utf8");
  assert.equal(/supabase|fetch\(|createClient/.test(src), false, "fixtures must stay offline");
});

test("device UI copy is mapped in both languages", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/i18n.ts"), "utf8");
  const pairs = [
    ["อุปกรณ์ที่จับคู่แล้ว", "Paired devices"],
    ["เลือกอุปกรณ์", "Choose device"],
    ["ออฟไลน์", "Offline"],
    ["ต้องเข้าสู่ระบบใหม่", "Needs sign-in"],
  ];
  for (const [thai, english] of pairs) {
    assert.ok(src.includes(thai), `missing Thai source: ${thai}`);
    assert.ok(src.includes(english), `missing English mapping: ${english}`);
  }
});

test("new device manager and queue copy has Thai sources and English mappings", () => {
  const i18n = load("apps/web/lib/i18n.ts");
  const pairs = [
    ["ยังไม่ได้จับคู่อุปกรณ์", "No device paired yet"],
    ["เห็นล่าสุด", "Last seen"],
    ["เวอร์ชันแอป", "App version"],
    ["ความพร้อมของแหล่งข่าว", "Source readiness"],
    ["เพิกถอน", "Revoke"],
    ["หยุดชั่วคราว", "Paused"],
    ["ทำงานต่อ", "Resume"],
    ["ต้องยืนยันจากแหล่งข่าว", "Provider verification needed"],
    ["สถานะตัวอย่าง", "Preview states"],
    ["รออุปกรณ์ออนไลน์", "Waiting for the device to come online"],
    ["รออุปกรณ์ที่หยุดชั่วคราว", "Waiting because the device is paused"],
    ["กำลังทำงานบนอุปกรณ์", "Running on device"],
    ["เสร็จแล้วบนอุปกรณ์", "Done on device"],
    ["ไปที่ Settings → อุปกรณ์ แล้วกดทำงานต่อ", "Open Settings → Devices and press Resume"],
    ["รันบนอุปกรณ์ของฉัน", "Run on my computer"],
    ["อุปกรณ์ที่เลือกออฟไลน์อยู่ — งานจะรอในคิวจนกว่าจะเปิดเครื่อง"],
  ];
  for (const [source, english] of pairs) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping must exist for ${source}`);
    if (english) assert.equal(i18n.tr("en", source), english);
    assert.equal(i18n.tr("th", source), source);
  }
  const stayAwake =
    "คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ";
  assert.ok(Object.hasOwn(i18n.EN, stayAwake), "stay-awake hint needs an English mapping");
});
