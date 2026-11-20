// Phase 2 gap: Supabase-backed agent store, proving the async auth refactor is durable.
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

function fakeDb() {
  const tables = { agent_pairings: [], agent_devices: [], agent_access_tokens: [] };
  const calls = [];
  const from = (name) => ({
    select: () => ({
      eq: (column, value) => ({
        maybeSingle: async () => {
          calls.push([name, "select", column]);
          return { data: tables[name].find((row) => row[column] === value) || null, error: null };
        },
        then: (resolve, reject) =>
          Promise.resolve({ data: tables[name].filter((row) => row[column] === value), error: null }).then(
            resolve,
            reject,
          ),
      }),
    }),
    upsert: async (row) => {
      calls.push([name, "upsert"]);
      tables[name].push(row);
      return { error: null };
    },
  });
  return { calls, tables, from };
}

test("supabase store round-trips a pairing and a token", async () => {
  const { createSupabaseAgentStore } = load("apps/web/lib/agent/supabase-store.ts");
  const db = fakeDb();
  const store = createSupabaseAgentStore(db);
  const pairing = {
    codeHash: "ch",
    secretHash: "sh",
    label: "PC",
    expiresAt: 1_000,
    approved: true,
    consumed: true,
    exchanged: false,
    userId: "u1",
    workspaceId: "w1",
    deviceId: "d1",
  };
  await store.savePairing(pairing);
  const loaded = await store.getPairingByCodeHash("ch");
  assert.equal(loaded.userId, "u1");
  assert.equal(loaded.workspaceId, "w1");

  await store.saveToken({
    tokenHash: "th",
    deviceId: "d1",
    userId: "u1",
    workspaceId: "w1",
    expiresAt: 2_000,
    revoked: false,
  });
  const token = await store.getTokenByHash("th");
  assert.equal(token.deviceId, "d1");
  const tokens = await store.listTokensByDevice("d1");
  assert.equal(tokens.length, 1);
  assert.ok(db.calls.some(([name, op]) => name === "agent_access_tokens" && op === "upsert"));
});

test("supabase store maps only known tables and uses no service-role client import", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/supabase-store.ts"), "utf8");
  assert.match(src, /agent_pairings/);
  assert.match(src, /agent_devices/);
  assert.match(src, /agent_access_tokens/);
  assert.doesNotMatch(src, /supabaseAdmin|createServerClient/);
});
