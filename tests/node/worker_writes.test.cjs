// Worker writes must never be silently swallowed before a job is marked done.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.js`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const ensureOkPath = path.resolve(__dirname, "..", "..", "apps/worker/src/ensure-ok.ts");

test("ensureOk rejects a failed DB write with status and body", async () => {
  const { ensureOk } = loadTs(ensureOkPath);
  await assert.rejects(
    () =>
      ensureOk({
        ok: false,
        status: 500,
        text: async () => "permission denied for table jobs",
      }),
    /supabase 500: permission denied/,
  );
});

test("ensureOk resolves a successful write", async () => {
  const { ensureOk } = loadTs(ensureOkPath);
  await ensureOk({ ok: true, status: 204, text: async () => "" });
});

test("a failing patch prevents runJob from marking the job done", async () => {
  const { runJob } = loadTs(
    path.resolve(__dirname, "..", "..", "apps/worker/src/job-runner.ts"),
  );
  const updates = [];
  await runJob(
    { id: 7, kind: "fetch", payload: { q: "x" }, workspace_id: "w1" },
    1,
    {
      fetch: async () => ({ ok: true, json: async () => ({ added: 1 }) }),
      patch: async (id, body) => {
        updates.push({ id, body });
        if (body.status === "done") throw new Error("supabase 500: write failed");
      },
      api: "http://api",
      maxAttempts: 3,
    },
  );
  assert.equal(updates.at(-1).body.status, "queued");
  assert.notEqual(updates.at(-1).body.status, "done");
});
