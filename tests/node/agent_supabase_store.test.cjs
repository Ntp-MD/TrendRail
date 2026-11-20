// Supabase-backed agent store: durable pairing, credential, token, heartbeat and readiness
// paths. The client is injected; this suite never creates a Supabase client.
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

const SOURCE_STATE = load("apps/web/lib/agent/source-state.ts");

function fakeDb() {
  const tables = {
    agent_pairings: [],
    agent_devices: [],
    agent_access_tokens: [],
    agent_source_connections: [],
  };
  const rpcCalls = [];
  const matches = (row, filters) => filters.every(([column, value]) => row[column] === value);
  const from = (name) => ({
    select: () => {
      const filters = [];
      const chain = {
        eq(column, value) {
          filters.push([column, value]);
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          return chain;
        },
        maybeSingle: async () => ({
          data: tables[name].find((row) => matches(row, filters)) ?? null,
          error: null,
        }),
        then: (resolve, reject) =>
          Promise.resolve({
            data: tables[name].filter((row) => matches(row, filters)),
            error: null,
          }).then(resolve, reject),
      };
      return chain;
    },
    upsert: async (row) => {
      const key = ["code_hash", "id", "token_hash"].find((column) => column in row);
      const existing = tables[name].find((entry) => entry[key] === row[key]);
      if (existing) Object.assign(existing, row);
      else tables[name].push({ ...row });
      return { error: null };
    },
  });
  const rpc = async (name, args) => {
    rpcCalls.push([name, args]);
    if (name === "agent_approve_pairing") {
      return {
        data: {
          codeHash: args.p_code_hash,
          label: "Office PC",
          approved: true,
          consumed: true,
          exchanged: false,
          deviceId: args.p_device,
          userId: args.p_user,
          workspaceId: args.p_workspace,
        },
        error: null,
      };
    }
    if (name === "agent_consume_pairing") {
      return {
        data: { deviceId: "d1", userId: "u1", workspaceId: "w1", label: "Office PC" },
        error: null,
      };
    }
    if (name === "agent_heartbeat") return { data: { paused: true, revoked: false }, error: null };
    if (name === "agent_issue_token" || name === "agent_issue_credential") {
      return { data: true, error: null };
    }
    if (name === "agent_set_device_paused") return { data: true, error: null };
    if (name === "agent_set_source_state") return { data: true, error: null };
    return { data: null, error: null };
  };
  return { tables, rpcCalls, from, rpc };
}

test("pairing rows round-trip through columns and approval is a conditional RPC", async () => {
  const { createSupabaseAgentStore } = load("apps/web/lib/agent/supabase-store.ts", {
    "./source-state": SOURCE_STATE,
  });
  const db = fakeDb();
  const store = createSupabaseAgentStore(db, () => 1_000);
  const expiresAt = 1_000 + 600_000;
  await store.savePairing({
    codeHash: "ch",
    secretHash: "sh",
    label: "Office PC",
    expiresAt,
    approved: false,
    consumed: false,
    exchanged: false,
  });
  const saved = db.tables.agent_pairings[0];
  assert.equal(saved.code_hash, "ch");
  assert.equal(saved.polling_secret_hash, "sh");
  assert.equal(Date.parse(saved.expires_at), expiresAt);

  const loaded = await store.getPairingByCodeHash("ch");
  assert.equal(loaded.label, "Office PC");
  assert.equal(loaded.expiresAt, expiresAt);
  assert.equal(loaded.approved, false);

  const approved = await store.approvePairing("ch", {
    userId: "u1",
    workspaceId: "w1",
    deviceId: "d1",
  });
  assert.equal(approved, true);
  const rpc = db.rpcCalls.find(([name]) => name === "agent_approve_pairing");
  assert.equal(rpc[1].p_code_hash, "ch");
  assert.equal(rpc[1].p_device, "d1");

  const binding = await store.consumePairing("sh");
  assert.deepEqual(binding, {
    deviceId: "d1",
    userId: "u1",
    workspaceId: "w1",
    label: "Office PC",
  });
  assert.equal(db.rpcCalls.some(([name]) => name === "agent_consume_pairing"), true);
});

test("device, credential, token and heartbeat operations map to privileged RPCs", async () => {
  const { createSupabaseAgentStore } = load("apps/web/lib/agent/supabase-store.ts", {
    "./source-state": SOURCE_STATE,
  });
  const db = fakeDb();
  db.tables.agent_devices.push({
    id: "d1",
    user_id: "u1",
    workspace_id: "w1",
    label: "Office PC",
    paused: false,
    revoked_at: null,
    credential_hash: "hash",
    credential_expires_at: new Date(2_000).toISOString(),
    last_seen_at: new Date(1_000).toISOString(),
    app_version: "1.0.0",
    capabilities: { sources: ["tiktok"] },
  });
  db.tables.agent_access_tokens.push({
    token_hash: "th",
    device_id: "d1",
    expires_at: new Date(3_000).toISOString(),
    revoked_at: null,
  });
  db.tables.agent_source_connections.push({
    device_id: "d1",
    source: "tiktok",
    state: "login_required",
    reason_code: "session_expired",
    verified_at: new Date(1_500).toISOString(),
  });

  const store = createSupabaseAgentStore(db);
  const device = await store.getDevice("d1");
  assert.equal(device.paused, false);
  assert.equal(device.credentialHash, "hash");
  assert.equal(device.capabilities.sources[0], "tiktok");

  assert.equal(await store.issueCredential("d1", "new-hash", 5_000), true);
  assert.equal(await store.issueToken("d1", "new-token", 6_000, 1_000, 4), true);
  assert.equal(db.rpcCalls.some(([name]) => name === "agent_issue_token"), true);

  const token = await store.getTokenByHash("th");
  assert.equal(token.deviceId, "d1");
  assert.equal(token.revoked, false);

  const heartbeat = await store.heartbeat("d1", 1_000, "1.0.1", { sources: ["tiktok"] });
  assert.deepEqual(heartbeat, { paused: true, revoked: false });

  const sources = await store.listSources("d1");
  assert.equal(sources.length, 1);
  assert.equal(sources[0].state, "login_required");

  assert.equal(await store.setPaused("d1", true), true);
  assert.equal(await store.setSourceState("d1", "tiktok", "ready", "ok"), true);
});

test("supabase store maps only known tables and uses no service-role client import", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/supabase-store.ts"), "utf8");
  assert.match(src, /agent_pairings/);
  assert.match(src, /agent_devices/);
  assert.match(src, /agent_access_tokens/);
  assert.match(src, /agent_source_connections/);
  assert.doesNotMatch(src, /supabaseAdmin|createServerClient/);
});
