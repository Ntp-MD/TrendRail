// Durable completion: one service-role RPC performs the fenced transaction in Postgres.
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
  const crypto = require("node:crypto");
  const completionMock = {
    digestOf: (request) =>
      crypto
        .createHash("sha256")
        .update(
          JSON.stringify(
            request.items
              .map((item) => ({ url: String(item.url ?? ""), title: String(item.title ?? "") }))
              .sort((a, b) => a.url.localeCompare(b.url)),
          ),
        )
        .digest("hex"),
  };
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "./completion") return completionMock;
    if (id === "server-only") return {};
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const REQUEST = {
  jobId: 7,
  attemptId: "a1",
  deviceId: "d1",
  receiptId: "r1",
  items: [{ url: "https://www.tiktok.com/@u/video/1", title: "One" }],
};

function fakeClient(response) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return response;
    },
  };
}

test("durable completion maps the RPC result to a receipt", async () => {
  const { createDurableComplete } = load("apps/web/lib/agent/completion-store.ts");
  const client = fakeClient({
    data: [{ accepted: 1, receipt_id: "r1", replay: false }],
    error: null,
  });
  const result = await createDurableComplete(client)(REQUEST, 0);
  assert.equal(result.ok, true);
  assert.equal(result.inserted, 1);
  assert.equal(result.receiptId, "r1");
  assert.equal(client.calls[0].name, "agent_complete_job");
  assert.equal(client.calls[0].args.p_device, "d1");
  assert.equal(JSON.stringify(client.calls[0].args).includes("polling"), false);
});

test("durable completion fails closed on RPC error or conflict", async () => {
  const { createDurableComplete } = load("apps/web/lib/agent/completion-store.ts");
  const failed = await createDurableComplete(fakeClient({ data: null, error: new Error("denied") }))(
    REQUEST,
    0,
  );
  assert.equal(failed.ok, false);
  assert.match(failed.reason, /unavailable/);
  const conflict = await createDurableComplete(
    fakeClient({ data: [{ accepted: 0, receipt_id: "", replay: false, conflict: true }], error: null }),
  )(REQUEST, 0);
  assert.equal(conflict.ok, false);
});

test("completion migration uses one locked transaction and service-role function", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261120000004_agent_completion.sql"),
    "utf8",
  );
  const lowered = sql.toLowerCase();
  assert.match(lowered, /for update/);
  assert.match(lowered, /security definer/);
  assert.match(lowered, /set search_path = public, pg_temp/);
  assert.match(lowered, /revoke all on function/);
  assert.match(lowered, /on conflict do nothing/);
});
