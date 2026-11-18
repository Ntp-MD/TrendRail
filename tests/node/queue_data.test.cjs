// Queue data signal: worker health and the extra columns recent jobs need.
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
    // `server-only` throws outside a React Server Component; the fixture stubs it out.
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

/**
 * Load jobs.ts with every boundary mocked. `state` is mutable so each test controls
 * the variant, the worker heartbeat, the jobs rows, and the active workspace.
 */
function harness() {
  const state = {
    variant: "prod",
    lastSeen: null,
    jobs: [],
    workspaceId: null,
    selects: [],
    filters: [],
    orders: [],
    limits: [],
    dbCalls: [],
  };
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
        order(column, options) {
          state.orders.push({ table, column, ...options });
          return builder;
        },
        limit(n) {
          state.limits.push({ table, n });
          return builder;
        },
        maybeSingle() {
          return Promise.resolve({
            data: state.lastSeen ? { last_seen: state.lastSeen } : null,
            error: null,
          });
        },
        then(resolve, reject) {
          return Promise.resolve({ data: state.jobs, error: null }).then(resolve, reject);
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

test("getQueueHealth reports offline when last_seen is older than 30 seconds", async () => {
  const { jobs, state } = harness();
  const originalNow = Date.now;
  Date.now = () => NOW;
  state.lastSeen = new Date(NOW - 60_000).toISOString();
  try {
    assert.deepEqual(await jobs.getQueueHealth(), {
      online: false,
      lastSeen: state.lastSeen,
    });
    assert.ok(state.dbCalls.includes("worker_status"), "expected a worker_status read");
    assert.ok(
      state.filters.some(
        (filter) =>
          filter.table === "worker_status" && filter.column === "id" && filter.value === 1,
      ),
      "expected an eq(id, 1) filter on worker_status",
    );
  } finally {
    Date.now = originalNow;
  }
});

test("getQueueHealth reports online for a fresh last_seen", async () => {
  const { jobs, state } = harness();
  const originalNow = Date.now;
  Date.now = () => NOW;
  state.lastSeen = new Date(NOW - 5_000).toISOString();
  try {
    assert.deepEqual(await jobs.getQueueHealth(), {
      online: true,
      lastSeen: state.lastSeen,
    });
  } finally {
    Date.now = originalNow;
  }
});

test("getQueueHealth is offline in mockup without calling Supabase", async () => {
  const { jobs, state } = harness();
  state.variant = "mockup";
  // Even a fresh heartbeat is ignored: the read-only demo has no worker.
  state.lastSeen = new Date(Date.now()).toISOString();
  assert.deepEqual(await jobs.getQueueHealth(), { online: false, lastSeen: null });
  assert.deepEqual(state.dbCalls, []);
});

test("getJob selects the lease fields the overlay discard rule reads", async () => {
  const { jobs, state } = harness();
  state.lastSeen = new Date(NOW - 5_000).toISOString();
  await jobs.getJob(12);
  const select = state.selects.find((entry) => entry.table === "jobs");
  assert.ok(select, "expected a jobs select");
  assert.match(select.columns, /lease_until/);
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
