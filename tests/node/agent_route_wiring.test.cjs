// Phase 2 gap: real Next route files wiring the durable pairing handlers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function loadRoute(relativePath, variant) {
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
  let handlerCalls = 0;
  const mocks = {
    "@/lib/variant": { appVariant: () => variant },
    "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
    "@/lib/agent/auth": {
      createAgentAuth: () => ({ startPairing: async () => ({}), exchangeToken: async () => ({}) }),
    },
    "@/lib/agent/supabase-store": { createSupabaseAgentStore: () => ({}) },
    "@/lib/agent/durable-store": {
      checkDurableRateLimit: async () => ({ allowed: true, retryAfter: 0 }),
    },
    "@/lib/agent/routes": {
      createPairingHandler: () => async () => {
        handlerCalls += 1;
        return { status: 200, body: { ok: true } };
      },
    },
    "@/lib/agent/http": { machineError: (status, code) => ({ status, body: { error: code } }) },
  };
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return { route: loaded.exports, calls: () => handlerCalls };
}

function withFlag(value, fn) {
  const previous = process.env.DEVICE_AGENT_ENABLED;
  if (value === undefined) delete process.env.DEVICE_AGENT_ENABLED;
  else process.env.DEVICE_AGENT_ENABLED = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.DEVICE_AGENT_ENABLED;
    else process.env.DEVICE_AGENT_ENABLED = previous;
  }
}

const START = "apps/web/app/api/agent/v1/pairing/start/route.ts";
const TOKEN = "apps/web/app/api/agent/v1/pairing/token/route.ts";

test("pairing start route fails closed outside prod or without the flag", async () => {
  const { route } = loadRoute(START, "mockup");
  await withFlag("1", async () => {
    const result = await route.POST({});
    assert.equal(result.status, 403);
  });
  const prod = loadRoute(START, "prod");
  await withFlag(undefined, async () => {
    const result = await prod.route.POST({});
    assert.equal(result.status, 403);
  });
});

test("pairing start and token routes wire the handler when enabled", async () => {
  const start = loadRoute(START, "prod");
  await withFlag("1", async () => {
    assert.equal((await start.route.POST({})).status, 200);
  });
  assert.equal(start.calls(), 1);

  const token = loadRoute(TOKEN, "prod");
  await withFlag("1", async () => {
    assert.equal((await token.route.POST({})).status, 200);
  });
  assert.equal(token.calls(), 1);
});
