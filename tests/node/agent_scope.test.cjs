// Phase 5: server-side enforcement of the device search scope (one keyword, one source).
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

const protocol = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, "backend/device_agent/protocol.json"),
    "utf8",
  ),
);
const { validateDeviceScope } = load("apps/web/lib/agent/scope.ts", {
  "./protocol": { AGENT_PROTOCOL: protocol },
});

const base = { executionTarget: "device", keyword: "AI", sources: ["tiktok"] };

test("a single supported browser source with a keyword is accepted", () => {
  assert.deepEqual(validateDeviceScope(base), { ok: true });
});

test("device mode rejects more than one source", () => {
  const result = validateDeviceScope({ ...base, sources: ["tiktok", "fbads"] });
  assert.equal(result.ok, false);
  assert.match(result.reason, /single_source/);
});

test("device mode rejects a missing keyword", () => {
  const result = validateDeviceScope({ ...base, keyword: "" });
  assert.equal(result.ok, false);
  assert.match(result.reason, /keyword_required/);
});

test("device mode rejects server-only sources", () => {
  const result = validateDeviceScope({ ...base, sources: ["youtube"] });
  assert.equal(result.ok, false);
  assert.match(result.reason, /unsupported_source/);
});

test("device mode rejects profile searches and non-fetch jobs", () => {
  assert.match(validateDeviceScope({ ...base, profileId: "p1" }).reason, /keyword_only/);
  assert.match(validateDeviceScope({ ...base, kind: "collect" }).reason, /unsupported_kind/);
});

test("server mode keeps the existing multi-source behavior", () => {
  assert.deepEqual(
    validateDeviceScope({
      executionTarget: "server",
      keyword: "AI",
      sources: ["youtube", "gnews"],
    }),
    { ok: true },
  );
});
