// Health route: per-worker status and last claimed job, with the legacy worker shape intact.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadTs(filename, mocks) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

test("health stays ok when workspace context is missing for progress", async () => {
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  const supabaseAdmin = () => ({
    from() {
      const builder = {
        select() {
          return builder;
        },
        then(resolve) {
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return builder;
    },
  });
  const route = loadTs(
    path.resolve(__dirname, "..", "..", "apps/web/app/api/health/route.ts"),
    {
      "@/lib/data/items": { countItems: async () => 5 },
      "@/lib/supabase/server": { supabaseAdmin },
      "@/lib/variant": { appVariant: () => "prod" },
      "@/lib/workspaces/scoped": {
        activeWorkspaceId: async () => {
          throw new Error("workspace context missing");
        },
      },
      "@/lib/mock/fixtures": { MOCK_JOBS: [], MOCK_QUEUED_JOB: null, MOCK_STALE_JOB: null },
    },
  );
  try {
    const response = await route.GET();
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.equal(data.progress.lastJobId, null);
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("health reports each worker and the last claimed job, keeping the legacy worker shape", async () => {
  const NOW = Date.parse("2026-11-19T12:00:00Z");
  const originalNow = Date.now;
  const originalUserId = process.env.SUPABASE_USER_ID;
  Date.now = () => NOW;
  process.env.SUPABASE_USER_ID = "user-1";

  const heartbeats = [
    { id: 1, last_seen: new Date(NOW - 5_000).toISOString(), note: "node" },
    { id: 2, last_seen: new Date(NOW - 3_600_000).toISOString(), note: "python" },
  ];
  const jobs = [
    {
      id: 19,
      kind: "collect",
      status: "done",
      started_at: new Date(NOW - 60_000).toISOString(),
      user_id: "user-1",
    },
  ];
  const supabaseAdmin = () => ({
    from(table) {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        in() {
          return builder;
        },
        not() {
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        maybeSingle() {
          const row = table === "worker_status" ? heartbeats[0] : jobs[0];
          return Promise.resolve({ data: row ?? null, error: null });
        },
        then(resolve) {
          const rows = table === "worker_status" ? heartbeats : jobs;
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return builder;
    },
  });

  try {
    const route = loadTs(
      path.resolve(__dirname, "..", "..", "apps/web/app/api/health/route.ts"),
      {
        "@/lib/data/items": { countItems: async () => 5 },
        "@/lib/supabase/server": { supabaseAdmin },
        "@/lib/variant": { appVariant: () => "prod" },
        "@/lib/workspaces/scoped": { activeWorkspaceId: async () => null },
        "@/lib/mock/fixtures": { MOCK_JOBS: [], MOCK_QUEUED_JOB: null, MOCK_STALE_JOB: null },
      },
    );
    const response = await route.GET();
    const data = await response.json();

    assert.equal(data.ok, true);
    assert.equal(data.worker.stale, false, "legacy aggregate stays non-stale when node is fresh");
    assert.deepEqual(
      data.workers.map((worker) => [worker.name, worker.online]),
      [
        ["node", true],
        ["python", false],
      ],
    );
    assert.equal(data.progress.lastJobId, 19);
  } finally {
    Date.now = originalNow;
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});
