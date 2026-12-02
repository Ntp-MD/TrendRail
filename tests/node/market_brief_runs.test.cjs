// Market brief run store: claim, replay, latest read and finish contracts.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const STORE = path.resolve("apps/web/lib/data/market-brief-runs.ts");
const KEY = "request-key-0000000001";
const payload = {
  version: 2,
  status: "found",
  name: "Refill packaging",
  scopeKey: "abc12345",
  checkedAt: "2026-11-29T12:00:00Z",
  plan: { questions: [], gaps: ["no-competitors"] },
  questions: [],
  attempts: [],
  findings: [
    {
      id: "discovery-1-abc",
      questionId: "discovery-1",
      kind: "discovery",
      title: "Hotel notice",
      body: "Refill",
      why: "same-customers",
      url: "https://hotel.example/notice",
      source: "web",
      published: "",
      observedAt: "2026-11-29T12:00:00Z",
      matches: ["refill"],
      goalMatch: false,
      limitation: "Publication date unknown",
    },
  ],
  gaps: ["no-competitors"],
};

function loadStore(options = {}) {
  const calls = { tables: [], inserts: [], updates: [], selects: [], eq: [], neqs: [], orders: [], limits: [] };
  let inserted = false;
  let lastSelect = "";
  const chain = {
    insert(row) {
      inserted = true;
      calls.inserts.push(row);
      return chain;
    },
    select(columns) {
      lastSelect = columns;
      calls.selects.push(columns);
      return chain;
    },
    update(row) {
      calls.updates.push(row);
      return chain;
    },
    eq(column, value) {
      calls.eq.push([column, value]);
      return chain;
    },
    neq(column, value) {
      calls.neqs.push([column, value]);
      return chain;
    },
    order(column, options = {}) {
      calls.orders.push([column, options]);
      return chain;
    },
    limit(value) {
      calls.limits.push(value);
      return chain;
    },
    maybeSingle: async () => {
      if (lastSelect === "id,created_at") return { data: options.active ?? null, error: null };
      if (inserted) {
        return {
          data: options.insertError ? null : { id: "run-1" },
          error: options.insertError ?? null,
        };
      }
      if (options.insertError) return { data: options.existing ?? null, error: null };
      return { data: options.latest ?? null, error: options.latestError ?? null };
    },
    then: (resolve) => Promise.resolve({ data: null, error: null }).then(resolve),
  };
  const db = {
    from(table) {
      calls.tables.push(table);
      inserted = false;
      lastSelect = "";
      return chain;
    },
  };
  const store = loadTsModule(STORE, {
    "server-only": {},
    "@/lib/supabase/server": { supabaseAdmin: () => db },
  });
  return { store, calls };
}

test("a fresh key claims one workspace run with the scope and public request", async () => {
  const { store, calls } = loadStore();
  assert.deepEqual(
    await store.beginMarketBriefRun({
      workspaceId: "ws-1",
      idempotencyKey: KEY,
      scopeKey: "abc12345",
      subject: "Refill packaging",
      request: { topic: "Refill packaging" },
    }),
    { kind: "started", runId: "run-1" },
  );
  assert.deepEqual(calls.tables, ["market_brief_runs", "market_brief_runs"]);
  assert.deepEqual(calls.inserts[0], {
    workspace_id: "ws-1",
    idempotency_key: KEY,
    scope_key: "abc12345",
    subject: "Refill packaging",
    request: { topic: "Refill packaging" },
  });
});

test("an active run for the same scope reports busy without inserting", async () => {
  const { store, calls } = loadStore({
    active: { id: "active-1", created_at: new Date().toISOString() },
  });
  assert.deepEqual(
    await store.beginMarketBriefRun({
      workspaceId: "ws-1",
      idempotencyKey: KEY,
      scopeKey: "abc12345",
      subject: "Refill packaging",
      request: {},
    }),
    { kind: "busy" },
  );
  assert.deepEqual(calls.inserts, []);
});

test("a stale running run for the same scope is failed before claiming", async () => {
  const { store, calls } = loadStore({
    active: {
      id: "stale-1",
      created_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    },
  });
  assert.deepEqual(
    await store.beginMarketBriefRun({
      workspaceId: "ws-1",
      idempotencyKey: KEY,
      scopeKey: "abc12345",
      subject: "Refill packaging",
      request: {},
    }),
    { kind: "started", runId: "run-1" },
  );
  assert.equal(calls.updates[0].status, "failed");
  assert.equal(calls.updates[0].result.status, "failed");
});

test("a repeated key replays the stored result instead of searching again", async () => {
  const { store, calls } = loadStore({
    insertError: { code: "23505", message: "duplicate key" },
    existing: { status: "done", result: payload },
  });
  assert.deepEqual(
    await store.beginMarketBriefRun({
      workspaceId: "ws-1",
      idempotencyKey: KEY,
      scopeKey: "abc12345",
      subject: "Refill packaging",
      request: {},
    }),
    { kind: "replay", result: payload },
  );
  assert.ok(calls.eq.some(([column, value]) => column === "workspace_id" && value === "ws-1"));
  assert.ok(calls.eq.some(([column, value]) => column === "idempotency_key" && value === KEY));
});

test("an unfinished or malformed stored run reports busy", async () => {
  for (const existing of [
    { status: "running", result: null },
    { status: "done", result: { status: "found", name: "Old result", rows: [] } },
  ]) {
    const { store } = loadStore({
      insertError: { code: "23505", message: "duplicate key" },
      existing,
    });
    assert.deepEqual(
      await store.beginMarketBriefRun({
        workspaceId: "ws-1",
        idempotencyKey: KEY,
        scopeKey: "abc12345",
        subject: "Refill packaging",
        request: {},
      }),
      { kind: "busy" },
    );
  }
});

test("an unrelated database error fails the claim", async () => {
  const { store } = loadStore({ insertError: { code: "42501", message: "denied" } });
  await assert.rejects(
    store.beginMarketBriefRun({
      workspaceId: "ws-1",
      idempotencyKey: KEY,
      scopeKey: "abc12345",
      subject: "Refill packaging",
      request: {},
    }),
    /market brief claim: denied/,
  );
});

test("finish updates only the running run in the same workspace and key", async () => {
  const { store, calls } = loadStore();
  await store.finishMarketBriefRun({
    workspaceId: "ws-1",
    idempotencyKey: KEY,
    status: "done",
    result: payload,
  });
  assert.deepEqual(calls.updates[0], { status: "done", result: payload });
  for (const pair of [
    ["workspace_id", "ws-1"],
    ["idempotency_key", KEY],
    ["status", "running"],
  ]) {
    assert.ok(calls.eq.some(([column, value]) => column === pair[0] && value === pair[1]));
  }
});

test("latest read is workspace-scoped, newest first and treats malformed rows as absent", async () => {
  const { store, calls } = loadStore({ latest: { result: payload } });
  assert.deepEqual(await store.readLatestMarketBriefRun("ws-1"), payload);
  assert.ok(calls.eq.some(([column, value]) => column === "workspace_id" && value === "ws-1"));
  assert.ok(calls.eq.some(([column, value]) => column === "status" && value === "done"));
  assert.ok(
    calls.orders.some(([column, options]) => column === "created_at" && options.ascending === false),
  );
  assert.ok(calls.limits.includes(1));

  const savedTopic = "Google Ads | SME | Thailand | itopplus.com";
  const stored = loadStore({ latest: { result: payload, request: { topic: savedTopic } } });
  assert.deepEqual(await stored.store.readLatestMarketBriefRun("ws-1"), { ...payload, publicTopic: savedTopic });

  const malformed = loadStore({ latest: { result: { status: "found", name: "Old" } } });
  assert.equal(await malformed.store.readLatestMarketBriefRun("ws-1"), null);

  const failed = loadStore({ latestError: { message: "offline" } });
  assert.equal(await failed.store.readLatestMarketBriefRun("ws-1"), null);
});

test("previous read is scoped to the same workspace and scope and excludes the current run", async () => {
  const { store, calls } = loadStore({ latest: { result: payload } });
  assert.deepEqual(
    await store.readPreviousMarketBriefRun("ws-1", "abc12345", "run-1"),
    payload,
  );
  assert.ok(calls.eq.some(([column, value]) => column === "workspace_id" && value === "ws-1"));
  assert.ok(calls.eq.some(([column, value]) => column === "scope_key" && value === "abc12345"));
  assert.ok(calls.neqs.some(([column, value]) => column === "id" && value === "run-1"));
});
