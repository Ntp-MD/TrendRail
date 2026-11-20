// Phase 5: offline device states and bilingual copy for the agent UI.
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

test("mockup agent fixtures cover offline, unpaired, login-required and expired states", () => {
  const { MOCK_AGENT_STATES } = load("apps/web/lib/mock/agent-fixtures.ts");
  const states = MOCK_AGENT_STATES.map((row) => row.state);
  for (const expected of ["online", "offline", "unpaired", "needs_login", "expired_attempt"]) {
    assert.ok(states.includes(expected), `missing ${expected}`);
  }
  assert.equal(new Set(states).size, states.length, "states must be distinct");
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/mock/agent-fixtures.ts"), "utf8");
  assert.equal(/supabase|fetch\(/.test(src), false, "mockup must stay offline");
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
