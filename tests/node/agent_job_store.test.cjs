// Machine job store: device-scoped claim/renew backed by the service-role adapter.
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

const SCOPE = { deviceId: "d1", userId: "u1", workspaceId: "w1" };

function fakeDb() {
  const calls = [];
  const row = { id: 7, device_id: "d1", requested_by: "u1", workspace_id: "w1", status: "queued" };
  let lastPatch = null;
  const chain = {
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    select: () => chain,
    maybeSingle: async () => ({ data: { ...row, ...(lastPatch ?? {}) }, error: null }),
  };
  return {
    calls,
    patch: () => lastPatch,
    from: () => ({
      select: () => chain,
      update: (patch) => {
        lastPatch = patch;
        calls.push(["update", patch]);
        return chain;
      },
    }),
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "agent_recover_expired") return { data: 2, error: null };
      if (name === "agent_cancel_ack") return { data: true, error: null };
      if (name === "agent_claim_job") {
        return {
          data: { ...row, status: "running", attempt_id: args.p_attempt },
          error: null,
        };
      }
      return { data: { ...row }, error: null };
    },
  };
}

test("job store finds only device-scoped queued work and claims through the RPC", async () => {
  const { createSupabaseJobStore } = load("apps/web/lib/agent/job-store.ts");
  const db = fakeDb();
  const store = createSupabaseJobStore(db);
  const found = await store.findQueued(SCOPE);
  assert.equal(found.id, 7);

  const claimed = await store.claim(7, SCOPE, "a1", "2026-11-20T00:02:00.000Z");
  assert.equal(claimed.attempt_id, "a1");
  const rpcCall = db.calls.find(([name]) => name === "agent_claim_job");
  assert.ok(rpcCall);
  assert.equal(rpcCall[1].p_job_id, 7);
  assert.equal(rpcCall[1].p_device, "d1");
  assert.equal(rpcCall[1].p_user, "u1");
  assert.equal(rpcCall[1].p_workspace, "w1");
});

test("job store recovers expired attempts and acknowledges cancellation with ISO times", async () => {
  const { createSupabaseJobStore } = load("apps/web/lib/agent/job-store.ts");
  const db = fakeDb();
  const store = createSupabaseJobStore(db, () => Date.parse("2026-11-21T00:00:00.000Z"));
  assert.equal(await store.recoverExpired(SCOPE, 3), 2);
  const recover = db.calls.find(([name]) => name === "agent_recover_expired");
  assert.equal(recover[1].p_device, "d1");
  assert.equal(recover[1].p_max_attempts, 3);
  assert.match(recover[1].p_now, /^\d{4}-\d{2}-\d{2}T/);

  assert.equal(await store.cancelAck(7, SCOPE, "a1"), true);
  const ack = db.calls.find(([name]) => name === "agent_cancel_ack");
  assert.equal(ack[1].p_job_id, 7);
  assert.equal(ack[1].p_attempt, "a1");
  assert.match(ack[1].p_now, /^\d{4}-\d{2}-\d{2}T/);
});
test("job store renewal keeps device and attempt predicates and records progress", async () => {
  const { createSupabaseJobStore } = load("apps/web/lib/agent/job-store.ts");
  const db = fakeDb();
  const store = createSupabaseJobStore(db);
  await store.renew(7, SCOPE, "a1", "2026-11-20T00:04:00.000Z", 12);
  assert.equal(db.patch().lease_until, "2026-11-20T00:04:00.000Z");
  assert.equal(db.patch().progress, 12);
  const source = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/job-store.ts"), "utf8");
  assert.match(source, /execution_target/);
  assert.match(source, /lease_owner/);
  assert.match(source, /attempt_id/);
});
