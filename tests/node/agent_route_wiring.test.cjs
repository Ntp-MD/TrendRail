// Next route files wiring the durable machine handlers and the feature flag.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function loadRoute(relativePath, variant, mocks) {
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

function withFlag(value, fn) {
  const previous = process.env.DEVICE_AGENT_ENABLED;
  if (value === undefined) delete process.env.DEVICE_AGENT_ENABLED;
  else process.env.DEVICE_AGENT_ENABLED = value;
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.DEVICE_AGENT_ENABLED;
    else process.env.DEVICE_AGENT_ENABLED = previous;
  });
}

function commonMocks(variant, calls) {
  const handler = (name) => async () => {
    calls.push(name);
    return { status: 200, body: { ok: true } };
  };
  return {
    "@/lib/variant": { appVariant: () => variant },
    "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
    "@/lib/agent/auth": {
      createAgentAuth: () => ({
        startPairing: async () => ({}),
        exchangePairing: async () => ({}),
        exchangeCredential: async () => ({}),
      }),
    },
    "@/lib/agent/supabase-store": { createSupabaseAgentStore: () => ({}) },
    "@/lib/agent/durable-store": {
      checkDurableRateLimit: async () => ({ allowed: true, retryAfter: 0 }),
    },
    "@/lib/agent/routes": {
      createPairingStartHandler: () => handler("start"),
      createPairingExchangeHandler: () => handler("exchange"),
      createCredentialExchangeHandler: () => handler("credential"),
    },
    "@/lib/agent/route-factory": {
      createMachineRoute: (kind) => handler(kind),
    },
    "@/lib/agent/http": { machineError: (status, code) => ({ status, body: { error: code } }) },
  };
}

const START = "apps/web/app/api/agent/v1/pairing/start/route.ts";
const PAIRING_EXCHANGE = "apps/web/app/api/agent/v1/pairing/token/route.ts";
const TOKEN = "apps/web/app/api/agent/v1/token/route.ts";
const SOURCE_READY = "apps/web/app/api/agent/v1/source-ready/route.ts";

test("machine routes fail closed outside prod or without the feature flag", async () => {
  const calls = [];
  const mockup = loadRoute(START, "mockup", commonMocks("mockup", calls));
  await withFlag("1", async () => {
    assert.equal((await mockup.POST({})).status, 403);
  });
  const prod = loadRoute(START, "prod", commonMocks("prod", calls));
  await withFlag(undefined, async () => {
    assert.equal((await prod.POST({})).status, 403);
  });
  assert.equal(calls.length, 0);
});

test("every machine entry point wires its handler when enabled", async () => {
  const expected = [
    [START, "start"],
    [PAIRING_EXCHANGE, "exchange"],
    [TOKEN, "credential"],
    [SOURCE_READY, "sourceReady"],
  ];
  for (const [routePath, name] of expected) {
    const calls = [];
    const route = loadRoute(routePath, "prod", commonMocks("prod", calls));
    await withFlag("1", async () => {
      assert.equal((await route.POST({})).status, 200);
    });
    assert.deepEqual(calls, [name]);
  }
});

test("pairing exchange route never reports a token instead of a credential", () => {
  const source = fs.readFileSync(path.join(ROOT, PAIRING_EXCHANGE), "utf8");
  assert.match(source, /createPairingExchangeHandler/);
  assert.doesNotMatch(source, /createPairingHandler\b/);
  const tokenSource = fs.readFileSync(path.join(ROOT, TOKEN), "utf8");
  assert.match(tokenSource, /createCredentialExchangeHandler/);
});
