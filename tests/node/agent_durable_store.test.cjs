// Phase 2 gap: durable rate-limit store backed by a database adapter, not process memory.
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

function fakeClient() {
  const rows = new Map();
  return {
    rpc: async (name, args) => {
      assert.equal(name, "agent_rate_limit");
      // The SQL function is public.agent_rate_limit(p_key, p_now, p_limit, p_window_ms);
      // PostgREST matches argument names exactly, so this guard mirrors the real contract.
      assert.deepEqual(Object.keys(args).sort(), ["p_key", "p_limit", "p_now", "p_window_ms"]);
      // PostgREST sends the JSON value straight to Postgres: timestamptz arguments must be
      // ISO strings, never epoch milliseconds.
      assert.equal(typeof args.p_now, "string");
      assert.match(args.p_now, /^\d{4}-\d{2}-\d{2}T/);
      const { p_key: key, p_now: nowIso, p_limit: limit, p_window_ms: windowMs } = args;
      const now = Date.parse(nowIso);
      const row = rows.get(key);
      if (!row || now >= row.reset_at) {
        rows.set(key, { count: 1, reset_at: now + windowMs });
        return { data: [{ allowed: true, retry_after: 0 }], error: null };
      }
      if (row.count >= limit) {
        return {
          data: { allowed: false, retry_after: Math.ceil((row.reset_at - now) / 1000) },
          error: null,
        };
      }
      row.count += 1;
      return { data: [{ allowed: true, retry_after: 0 }], error: null };
    },
  };
}

test("durable rate limit increments per key and returns Retry-After", async () => {
  const { checkDurableRateLimit } = load("apps/web/lib/agent/durable-store.ts");
  const client = fakeClient();
  const opts = { limit: 2, windowMs: 60_000 };
  const first = await checkDurableRateLimit(client, "ip-1", T0, opts);
  assert.equal(first.allowed, true);
  const second = await checkDurableRateLimit(client, "ip-1", T0 + 1000, opts);
  assert.equal(second.allowed, true);
  const blocked = await checkDurableRateLimit(client, "ip-1", T0 + 2000, opts);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter > 0);
  assert.equal((await checkDurableRateLimit(client, "ip-2", T0 + 2000, opts)).allowed, true);
  assert.equal((await checkDurableRateLimit(client, "ip-1", T0 + 61_000, opts)).allowed, true);
});

test("durable migration exists with RLS and no public grants", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261120000002_agent_rate_limits.sql"),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.agent_rate_limits/);
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql.toLowerCase(), /grant select/);
});
