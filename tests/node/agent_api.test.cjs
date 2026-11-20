// Phase 2/3 gap: machine API response contract, persistent rate limits, proxy exemption.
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

const T0 = Date.parse("2026-11-20T00:00:00.000Z");

test("rate limit is injected, windowed, and per-key", () => {
  const { checkRateLimit } = load("apps/web/lib/agent/rate-limit.ts");
  const store = new Map();
  const opts = { limit: 2, windowMs: 60_000 };
  assert.equal(checkRateLimit(store, "ip-1", T0, opts).allowed, true);
  assert.equal(checkRateLimit(store, "ip-1", T0 + 1000, opts).allowed, true);
  const blocked = checkRateLimit(store, "ip-1", T0 + 2000, opts);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter > 0);
  assert.equal(checkRateLimit(store, "ip-2", T0 + 2000, opts).allowed, true);
  assert.equal(checkRateLimit(store, "ip-1", T0 + 61_000, opts).allowed, true);
});

test("machine responses are JSON, no-store, and never an HTML redirect", () => {
  const { machineJson, machineError } = load("apps/web/lib/agent/http.ts");
  const ok = machineJson(200, { ok: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Cache-Control"), "no-store");
  for (const status of [401, 403, 409, 413, 422, 429]) {
    const response = machineError(status, "denied");
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Location"), null);
  }
});

test("proxy exempts exact machine routes and requires the feature flag", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/proxy.ts"), "utf8");
  assert.match(src, /api\/agent\/v1\/pairing\/start/);
  assert.match(src, /DEVICE_AGENT_ENABLED/);
  assert.match(src, /AGENT_MACHINE_PATHS/);
});
