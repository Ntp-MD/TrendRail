// The paused Device Agent must not appear as an active mockup collection path.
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

function enabledFor(variant, flag) {
  const previous = process.env.DEVICE_AGENT_ENABLED;
  if (flag === undefined) delete process.env.DEVICE_AGENT_ENABLED;
  else process.env.DEVICE_AGENT_ENABLED = flag;
  try {
    return load("apps/web/lib/agent/config.ts", {
      "@/lib/variant-core": { appVariant: () => variant },
    }).isDeviceAgentEnabled();
  } finally {
    if (previous === undefined) delete process.env.DEVICE_AGENT_ENABLED;
    else process.env.DEVICE_AGENT_ENABLED = previous;
  }
}

test("device execution is off in mockup and requires the explicit production flag", () => {
  assert.equal(enabledFor("mockup", "1"), false);
  assert.equal(enabledFor("live", "1"), false);
  assert.equal(enabledFor("prod", undefined), false);
  assert.equal(enabledFor("prod", "0"), false);
  assert.equal(enabledFor("prod", "1"), true);
});

test("mockup sources no longer include device jobs or device cards", () => {
  const jobs = fs.readFileSync(path.join(ROOT, "apps/web/lib/data/jobs.ts"), "utf8");
  const overview = fs.readFileSync(path.join(ROOT, "apps/web/app/live/(shell)/page.tsx"), "utf8");
  const settings = fs.readFileSync(path.join(ROOT, "apps/web/app/live/(shell)/settings/page.tsx"), "utf8");
  assert.doesNotMatch(jobs, /MOCK_DEVICE_JOBS/);
  assert.doesNotMatch(overview, /mockAgentDevices/);
  assert.doesNotMatch(settings, /mockAgentDevices/);
});

test("disabled-device copy is bilingual", () => {
  const i18n = load("apps/web/lib/i18n.ts");
  const thai = "การเก็บผ่านอุปกรณ์ถูกปิดไว้ชั่วคราว";
  assert.equal(i18n.tr("en", thai), "Device-based collection is disabled.");
  assert.equal(i18n.tr("th", thai), thai);
});
