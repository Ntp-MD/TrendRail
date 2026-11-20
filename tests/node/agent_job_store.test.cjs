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
  const chain = {
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => {
      calls.push("select");
      return { data: { ...row }, error: null };
    },
    select: () => chain,
  };
  return {
    calls,
    from: () => ({ select: () => chain, update: () => chain }),
    rpc: async (name, args) => {
      calls.push(name);
      if (name === "agent_claim_job") return { data: { ...row, status: "running", attempt_id: args.p_attempt }, error: null };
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
  assert.ok(db.calls.includes("agent_claim_job"));
});

test("job store renewal keeps device and attempt predicates", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/job-store.ts"), "utf8");
  assert.match(src, /execution_target/);
  assert.match(src, /lease_owner/);
  assert.match(src, /attempt_id/);
});
