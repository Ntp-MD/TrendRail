// Phase 2 gap: real machine route handlers for pairing start and token exchange.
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

function makeHandler(exchangeThrows = null) {
  const rateStore = new Map();
  const auth = {
    startPairing: (label) => ({
      code: "12345678",
      pollingSecret: "polling-secret-value",
      verificationPath: "/join/device",
      expiresInSeconds: 600,
      label,
    }),
    exchangeToken: (secret) => {
      if (exchangeThrows) throw new Error(exchangeThrows);
      if (secret !== "polling-secret-value") throw new Error("invalid");
      return { token: "issued-token-value", expiresInSeconds: 600 };
    },
  };
  const mocks = {
    "./auth": { createAgentAuth: () => auth },
    "./store": { createAgentStore: () => ({ pairings: new Map(), devices: new Map(), tokens: new Map() }) },
    "./http": {
      machineJson: (status, body) => ({ status, body, headers: { "Cache-Control": "no-store" } }),
      machineError: (status, code, retryAfter) => ({
        status,
        body: { error: code },
        headers: { "Cache-Control": "no-store", ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}) },
      }),
    },
    "./rate-limit": {
      checkRateLimit: (store, key, now, opts) => {
        const row = store.get(key) || { count: 0, resetAt: now + opts.windowMs };
        if (now >= row.resetAt) {
          store.set(key, { count: 1, resetAt: now + opts.windowMs });
          return { allowed: true, retryAfter: 0 };
        }
        if (row.count >= opts.limit) return { allowed: false, retryAfter: 30 };
        row.count += 1;
        store.set(key, row);
        return { allowed: true, retryAfter: 0 };
      },
    },
  };
  const { createPairingHandler } = load("apps/web/lib/agent/routes.ts", mocks);
  return {
    handler: createPairingHandler({
      auth,
      rateStore,
      now: () => 0,
      rateOptions: { limit: 2, windowMs: 60_000 },
    }),
    rateStore,
  };
}

function jsonRequest(body) {
  return {
    headers: { get: (name) => (name.toLowerCase() === "x-forwarded-for" ? "198.51.100.7" : null) },
    json: async () => body,
  };
}

test("pairing start returns the code and secret with no-store headers", async () => {
  const { handler } = makeHandler();
  const response = await handler(jsonRequest({ label: "Office PC" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.body.code, "12345678");
  assert.equal(response.body.pollingSecret, "polling-secret-value");
});

test("pairing start is rate limited with Retry-After", async () => {
  const { handler } = makeHandler();
  await handler(jsonRequest({ label: "Office PC" }));
  await handler(jsonRequest({ label: "Office PC" }));
  const blocked = await handler(jsonRequest({ label: "Office PC" }));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers["Retry-After"], "30");
});

test("token exchange validates the polling secret and issues an opaque token", async () => {
  const { handler } = makeHandler();
  const bad = await handler(jsonRequest({ pollingSecret: "wrong" }));
  assert.equal(bad.status, 401);
  const ok = await handler(jsonRequest({ pollingSecret: "polling-secret-value" }));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.token, "issued-token-value");
});

test("route handlers import no Supabase client and put no secret in URLs", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/routes.ts"), "utf8");
  assert.equal(/supabaseAdmin|createServerClient|next\/headers/.test(src), false);
  assert.equal(/\?token=|secret=\$\{/.test(src), false);
});
