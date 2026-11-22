// Queue data signal: per-worker liveness, job progress, and the extra columns recent jobs need.
// Fixtures + a scripted PostgREST client only; never touches Supabase or the network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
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

/** Scripted DB: two heartbeat rows and a job list filtered like PostgREST would be. */
function harness() {
  const state = {
    variant: "prod",
    heartbeats: [],
    jobs: [],
    workspaceId: null,
    selects: [],
    filters: [],
    notFilters: [],
    orders: [],
    limits: [],
    dbCalls: [],
  };
  function filteredJobs() {
    let rows = state.jobs;
    const status = state.filters.find((f) => f.table === "jobs" && f.column === "status");
    if (status) rows = rows.filter((row) => status.values.includes(row.status));
    const workspace = state.filters.find((f) => f.table === "jobs" && f.column === "workspace_id");
    if (workspace) rows = rows.filter((row) => row.workspace_id === workspace.value);
    const user = state.filters.find((f) => f.table === "jobs" && f.column === "user_id");
    if (user) rows = rows.filter((row) => row.user_id === user.value);
    const notNull = state.notFilters.find(
      (f) => f.table === "jobs" && f.column === "started_at" && f.op === "is" && f.value === null,
    );
    if (notNull) rows = rows.filter((row) => row.started_at != null);
    const order = state.orders[state.orders.length - 1];
    if (order) {
      // Match PostgreSQL: DESC sorts NULLS FIRST, ASC sorts NULLS LAST.
      rows = [...rows].sort((a, b) => {
        const an = a[order.column] == null;
        const bn = b[order.column] == null;
        if (an && bn) return 0;
        if (an) return order.ascending === false ? -1 : 1;
        if (bn) return order.ascending === false ? 1 : -1;
        const av = a[order.column];
        const bv = b[order.column];
        if (av === bv) return 0;
        const asc = av < bv ? -1 : 1;
        return order.ascending === false ? -asc : asc;
      });
    }
    const limit = state.limits[state.limits.length - 1];
    if (limit) rows = rows.slice(0, limit.n);
    return rows;
  }
  const supabaseAdmin = () => ({
    from(table) {
      state.dbCalls.push(table);
      const builder = {
        select(columns) {
          state.selects.push({ table, columns });
          return builder;
        },
        eq(column, value) {
          state.filters.push({ table, column, value });
          return builder;
        },
        in(column, values) {
          state.filters.push({ table, column, values });
          return builder;
        },
        not(column, op, value) {
          state.notFilters.push({ table, column, op, value });
          return builder;
        },
        order(column, options) {
          state.orders.push({ table, column, ...options });
          return builder;
        },
        limit(n) {
          state.limits.push({ table, n });
          return builder;
        },
        maybeSingle() {
          if (table === "worker_status") {
            const id = state.filters.find((f) => f.table === "worker_status" && f.column === "id");
            const row = id ? state.heartbeats.find((r) => r.id === id.value) : state.heartbeats[0];
            return Promise.resolve({ data: row ?? null, error: null });
          }
          return Promise.resolve({ data: filteredJobs()[0] ?? null, error: null });
        },
        then(resolve, reject) {
          const rows = table === "worker_status" ? state.heartbeats : filteredJobs();
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  });
  const jobs = loadTs(path.resolve(__dirname, "..", "..", "apps/web/lib/data/jobs.ts"), {
    "@/lib/supabase/server": { supabaseAdmin },
    "@/lib/workspaces/scoped": { activeWorkspaceId: async () => state.workspaceId },
    "@/lib/variant": { appVariant: () => state.variant },
    "@/lib/mock/fixtures": { MOCK_JOBS: [], MOCK_QUEUED_JOB: null },
  });
  return { jobs, state };
}

const NOW = Date.parse("2026-11-18T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();
const emptyProgress = {
  lastJobId: null,
  lastJobKind: null,
  lastJobAt: null,
  lastJobStatus: null,
};
function bothHeartbeats(nodeAge, pythonAge) {
  return [
    { id: 1, last_seen: ago(nodeAge), note: "node" },
    { id: 2, last_seen: ago(pythonAge), note: "python" },
  ];
}

test("deriveQueueHealth judges each worker from its own row", () => {
  const { jobs } = harness();
  const health = jobs.deriveQueueHealth(bothHeartbeats(10_000, 86_400_000), emptyProgress, NOW);
  assert.deepEqual(
    health.workers.map((w) => [w.name, w.online]),
    [
      ["node", true],
      ["python", false],
    ],
  );
  assert.equal(health.online, true, "one fresh worker makes the aggregate online");
  assert.equal(health.lastSeen, ago(10_000), "aggregate last seen is the newest row");
});

test("deriveQueueHealth treats a missing row as offline", () => {
  const { jobs } = harness();
  const health = jobs.deriveQueueHealth(
    [{ id: 1, last_seen: ago(70_000), note: "node" }],
    emptyProgress,
    NOW,
  );
  assert.deepEqual(
    health.workers.map((w) => [w.name, w.online]),
    [
      ["node", false],
      ["python", false],
    ],
  );
  assert.equal(health.lastSeen, ago(70_000));
});

test("getQueueHealth reports both rows and reads the progress signal", async () => {
  const { jobs, state } = harness();
  const originalNow = Date.now;
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  Date.now = () => NOW;
  state.workspaceId = "ws-1";
  state.heartbeats = bothHeartbeats(60_000, 60_000);
  state.jobs = [
    { id: 19, kind: "collect", status: "done", started_at: ago(120_000), workspace_id: "ws-1" },
  ];
  try {
    const health = await jobs.getQueueHealth();
    assert.equal(health.online, false);
    assert.equal(health.workers.length, 2);
    assert.equal(health.progress.lastJobId, 19);
    assert.ok(state.dbCalls.includes("worker_status"));
    assert.ok(
      state.selects.some(
        (entry) => entry.table === "worker_status" && /id,\s*last_seen,\s*note/.test(entry.columns),
      ),
      "expected one read of both heartbeat rows",
    );
  } finally {
    Date.now = originalNow;
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("getQueueHealth is offline in mockup without calling Supabase", async () => {
  const { jobs, state } = harness();
  state.variant = "mockup";
  state.heartbeats = bothHeartbeats(5_000, 5_000);
  const health = await jobs.getQueueHealth();
  assert.equal(health.online, false);
  assert.equal(health.workers.length, 0);
  assert.deepEqual(health.progress, emptyProgress);
  assert.deepEqual(state.dbCalls, []);
});

test("getWorkerProgress returns the newest job a worker actually started", async () => {
  const { jobs, state } = harness();
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  state.jobs = [
    { id: 18, kind: "collect", status: "done", started_at: ago(300_000), user_id: "user-1" },
    { id: 19, kind: "collect", status: "running", started_at: ago(60_000), user_id: "user-1" },
    { id: 20, kind: "collect", status: "queued", started_at: null, user_id: "user-1" },
  ];
  try {
    assert.deepEqual(await jobs.getWorkerProgress(), {
      lastJobId: 19,
      lastJobKind: "collect",
      lastJobAt: ago(60_000),
      lastJobStatus: "running",
    });
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("getWorkerProgress skips in-scope jobs with no started_at", async () => {
  const { jobs, state } = harness();
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  state.jobs = [
    { id: 18, kind: "collect", status: "done", started_at: null, user_id: "user-1" },
    { id: 19, kind: "collect", status: "running", started_at: ago(60_000), user_id: "user-1" },
  ];
  try {
    assert.equal((await jobs.getWorkerProgress()).lastJobId, 19);
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("getWorkerProgress ignores a job from another workspace", async () => {
  const { jobs, state } = harness();
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  state.workspaceId = "ws-1";
  state.jobs = [
    { id: 18, kind: "collect", status: "done", started_at: ago(60_000), workspace_id: "ws-2" },
    { id: 19, kind: "collect", status: "done", started_at: ago(120_000), workspace_id: "ws-1" },
  ];
  try {
    assert.equal((await jobs.getWorkerProgress()).lastJobId, 19);
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("getJob selects the lease fields the overlay discard rule reads", async () => {
  const { jobs, state } = harness();
  state.heartbeats = bothHeartbeats(5_000, 5_000);
  await jobs.getJob(12);
  const select = state.selects.find((entry) => entry.table === "jobs");
  assert.ok(select, "expected a jobs select");
  assert.match(select.columns, /lease_until/);
  assert.match(select.columns, /execution_target/);
  assert.match(select.columns, /cancel_requested/);
});

test("listRecentJobs selects cancel_requested and lease_until", async () => {
  const { jobs, state } = harness();
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  state.workspaceId = "ws-1";
  try {
    await jobs.listRecentJobs(5);
    const select = state.selects.find((entry) => entry.table === "jobs");
    assert.ok(select, "expected a jobs select");
    assert.match(select.columns, /cancel_requested/);
    assert.match(select.columns, /lease_until/);
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});

test("listRecentJobs selects and returns the per-source payload", async () => {
  const { jobs, state } = harness();
  const originalUserId = process.env.SUPABASE_USER_ID;
  process.env.SUPABASE_USER_ID = "user-1";
  const payload = {
    perSource: {
      gnews: {
        source: "gnews",
        status: "done",
        startedAt: "2026-11-18T11:59:00Z",
        finishedAt: "2026-11-18T12:00:00Z",
        done: 114,
        total: 114,
        items: 114,
        error: null,
      },
    },
  };
  state.jobs = [
    {
      id: 30,
      kind: "collect",
      status: "done",
      progress: 114,
      total: 114,
      error: null,
      created_at: ago(60_000),
      cancel_requested: false,
      lease_until: null,
      user_id: "user-1",
      payload,
    },
  ];
  try {
    const rows = await jobs.listRecentJobs(5);
    assert.deepEqual(rows[0].payload, payload, "returned row exposes the payload");
    const select = state.selects.find((entry) => entry.table === "jobs");
    assert.ok(select, "expected a jobs select");
    assert.match(select.columns, /payload/, "jobs select includes payload");
  } finally {
    if (originalUserId === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = originalUserId;
  }
});
