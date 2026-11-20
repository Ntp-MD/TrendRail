// Machine entry points: pairing start, polling-secret exchange, credential exchange.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath, mocks) {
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

function handlers() {
  const auth = {
    startPairing: async (label) => ({
      code: "12345678",
      pollingSecret: "polling-secret-value",
      verificationPath: "/join/device",
      expiresInSeconds: 600,
      label,
    }),
    exchangePairing: async (secret) => {
      if (secret !== "polling-secret-value") throw new Error("invalid");
      return {
        deviceId: "d1",
        credential: "durable-credential-value",
        credentialExpiresAt: "2026-12-20T00:00:00.000Z",
        expiresInSeconds: 2_592_000,
        protocolVersion: 1,
      };
    },
    exchangeCredential: async (deviceId, credential) => {
      if (deviceId !== "d1" || credential !== "durable-credential-value") {
        throw new Error("invalid credential");
      }
      return { deviceId: "d1", token: "issued-token-value", expiresInSeconds: 600 };
    },
  };
  const mocks = {
    "./http": {
      machineJson: (status, body) => ({ status, body, headers: { "Cache-Control": "no-store" } }),
      machineError: (status, code, retryAfter) => ({
        status,
        body: { error: code },
        headers: {
          "Cache-Control": "no-store",
          ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
        },
      }),
    },
    "./rate-limit": { checkRateLimit: () => ({ allowed: true, retryAfter: 0 }) },
  };
  const routes = load("apps/web/lib/agent/routes.ts", mocks);
  const rateStore = new Map();
  const deps = {
    auth,
    rateStore,
    now: () => 0,
    rateOptions: { limit: 2, windowMs: 60_000 },
  };
  return {
    start: routes.createPairingStartHandler(deps),
    exchange: routes.createPairingExchangeHandler(deps),
    credential: routes.createCredentialExchangeHandler(deps),
    rateStore,
  };
}

function jsonRequest(body) {
  return {
    headers: {
      get: (name) => (name.toLowerCase() === "x-forwarded-for" ? "198.51.100.7" : null),
    },
    json: async () => body,
  };
}

test("pairing start returns the code and secret with no-store headers", async () => {
  const { start } = handlers();
  const response = await start(jsonRequest({ label: "Office PC" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.body.code, "12345678");
  assert.equal(response.body.pollingSecret, "polling-secret-value");
});

test("pairing start is rate limited with Retry-After", async () => {
  const routes = load("apps/web/lib/agent/routes.ts", {
    "./http": {
      machineJson: (status, body) => ({ status, body, headers: {} }),
      machineError: (status, code, retryAfter) => ({
        status,
        body: { error: code },
        headers: { "Retry-After": String(retryAfter) },
      }),
    },
    "./rate-limit": { checkRateLimit: () => ({ allowed: true, retryAfter: 0 }) },
  });
  let calls = 0;
  const handler = routes.createPairingStartHandler({
    auth: {
      startPairing: async () => ({}),
      exchangePairing: async () => ({}),
      exchangeCredential: async () => ({}),
    },
    rateStore: new Map(),
    now: () => 0,
    rateOptions: { limit: 2, windowMs: 60_000 },
    rateCheck: () => {
      calls += 1;
      return calls > 2
        ? { allowed: false, retryAfter: 30 }
        : { allowed: true, retryAfter: 0 };
    },
  });
  await handler(jsonRequest({}));
  await handler(jsonRequest({}));
  const blocked = await handler(jsonRequest({}));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers["Retry-After"], "30");
});

test("pairing exchange returns a durable credential, not an access token", async () => {
  const { exchange } = handlers();
  const bad = await exchange(jsonRequest({ pollingSecret: "wrong" }));
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error, "invalid_polling_secret");
  const ok = await exchange(jsonRequest({ pollingSecret: "polling-secret-value" }));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.credential, "durable-credential-value");
  assert.equal(ok.body.deviceId, "d1");
  assert.equal(ok.body.token, undefined);
});

test("credential exchange issues a short-lived access token", async () => {
  const { credential } = handlers();
  const bad = await credential(jsonRequest({ deviceId: "d1", credential: "nope" }));
  assert.equal(bad.status, 401);
  const missing = await credential(jsonRequest({ deviceId: "d1" }));
  assert.equal(missing.status, 422);
  const ok = await credential(
    jsonRequest({ deviceId: "d1", credential: "durable-credential-value" }),
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.body.token, "issued-token-value");
});

test("route handlers import no Supabase client and put no secret in URLs", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/routes.ts"), "utf8");
  assert.equal(/supabaseAdmin|createServerClient|next\/headers/.test(src), false);
  assert.equal(/\?token=|secret=\$\{/.test(src), false);
});
