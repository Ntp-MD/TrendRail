// Exercise the worker job runner with an in-memory fetch and patch; no network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const runner = load("apps/worker/src/job-runner.ts");

function job(over = {}) {
  return {
    id: 7,
    kind: "fetch",
    payload: { q: "SEO", sources: ["youtube"] },
    ...over,
  };
}

function deps({ response, requests = [], patches = [], maxAttempts = 3 } = {}) {
  return {
    fetch: async (url, init) => {
      requests.push({
        url,
        body: init?.body ? JSON.parse(init.body) : null,
        headers: init?.headers ?? {},
      });
      return response;
    },
    patch: async (id, body) => {
      patches.push({ id, body });
    },
    api: "http://127.0.0.1:8000",
    maxAttempts,
  };
}

function ok(body) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

test("workspace jobs send the workspace header and scope", async () => {
  const requests = [];
  await runner.runJob(
    job({ workspace_id: "11111111-1111-1111-1111-111111111111" }),
    1,
    deps({ response: ok({}), requests }),
  );
  assert.equal(
    requests[0].headers["X-TrendRail-Workspace"],
    "11111111-1111-1111-1111-111111111111",
  );
  assert.equal(requests[0].body.workspace_id, "11111111-1111-1111-1111-111111111111");
});

test("a cancelled response is terminal and not retried", async () => {
  const patches = [];
  await runner.runJob(
    job(),
    1,
    deps({ response: ok({ cancelled: true, counters: { written: 3 } }), patches }),
  );

  assert.equal(patches.length, 1);
  assert.equal(patches[0].body.status, "cancelled");
  assert.match(patches[0].body.error, /cancelled; 3 written; rerun is safe/);
});

test("failures requeue until the attempt limit", async () => {
  const patches = [];
  const failed = () => new Response("boom", { status: 500 });

  await runner.runJob(job(), 1, deps({ response: failed(), patches }));
  await runner.runJob(job(), 3, deps({ response: failed(), patches }));

  assert.equal(patches[0].body.status, "queued");
  assert.equal(patches[0].body.started_at, null);
  assert.equal(patches[1].body.status, "error");
  assert.match(patches[1].body.error, /fetch 500: boom/);
});

test("fetch jobs send the job id but not dry_run", async () => {
  const requests = [];
  await runner.runJob(job(), 1, deps({ response: ok({ added: 1 }), requests }));
  assert.equal(requests[0].url, "http://127.0.0.1:8000/api/fetch");
  assert.equal(requests[0].body.job_id, 7);
  assert.equal(Object.hasOwn(requests[0].body, "dry_run"), false);
});

test("an HTTP 200 with zero written rows and source errors retries, then fails", async () => {
  const patches = [];
  const empty = () => ok({ added: 0, duplicates: 0, errors: ["tiktok: login wall"] });

  await runner.runJob(job(), 1, deps({ response: empty(), patches, maxAttempts: 3 }));
  await runner.runJob(job(), 3, deps({ response: empty(), patches, maxAttempts: 3 }));

  assert.equal(patches[0].body.status, "queued", "a failed collection must be retried");
  assert.equal(patches[0].body.started_at, null);
  assert.match(patches[0].body.error, /login wall/);
  assert.equal(patches[1].body.status, "error", "retries exhausted must fail the job");
  assert.match(patches[1].body.error, /login wall/);
});

test("a collector counter of zero with errors is a failure too", async () => {
  const patches = [];
  await runner.runJob(
    job({ kind: "refresh_views" }),
    3,
    deps({
      response: ok({ counters: { written: 0 }, errors: ["collect: blocked"] }),
      patches,
      maxAttempts: 3,
    }),
  );
  assert.equal(patches[0].body.status, "error");
  assert.match(patches[0].body.error, /blocked/);
});

test("items written despite errors stay done with the error note", async () => {
  const patches = [];
  await runner.runJob(
    job(),
    1,
    deps({ response: ok({ added: 2, errors: ["gnews: rate limited"] }), patches }),
  );
  assert.equal(patches[0].body.status, "done");
  assert.match(patches[0].body.error, /rate limited/);
});
