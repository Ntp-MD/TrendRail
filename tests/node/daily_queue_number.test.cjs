const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const feedback = loadTsModule(path.resolve(__dirname, "../../apps/web/lib/job-feedback.ts"), {
  "@/lib/data/sources": {},
  "@/lib/i18n": {},
});
const { dailyJobNumbers } = feedback;

test("queue numbering follows creation order and resets at Bangkok midnight", () => {
  const jobs = [
    { id: 91, created_at: "2026-11-23T18:00:00Z" },
    { id: 75, created_at: "2026-11-23T05:00:00Z" },
    { id: 63, created_at: "2026-11-23T02:00:00Z" },
  ];
  const numbers = dailyJobNumbers(jobs);
  assert.deepEqual(jobs.map(({ id }) => numbers.get(id)), [1, 2, 1]);
});

test("an identical creation time uses ascending job id", () => {
  const created_at = "2026-11-23T17:00:00Z";
  const numbers = dailyJobNumbers([{ id: 42, created_at }, { id: 38, created_at }]);
  assert.equal(numbers.get(38), 1);
  assert.equal(numbers.get(42), 2);
});

test("missing and invalid creation times keep the database id", () => {
  const numbers = dailyJobNumbers([{ id: 21 }, { id: 22, created_at: null }, { id: 23, created_at: "invalid" }]);
  for (const id of [21, 22, 23]) assert.equal(numbers.get(id), id);
});

test("uses the older same-day job count and PostgreSQL timestamp precision", () => {
  const jobs = [
    { id: 31, created_at: "2026-11-23T12:00:00.123002Z" },
    { id: 32, created_at: "2026-11-23T12:00:00.123001Z", precedingDayJobs: 9 },
    { id: 33, created_at: "2026-11-23T17:00:00Z" },
  ];
  const numbers = dailyJobNumbers(jobs);
  assert.deepEqual(jobs.map(({ id }) => numbers.get(id)), [11, 10, 1]);
});

test("a five-job window keeps its full-day numbering in the selected workspace", async (t) => {
  const created_at = "2026-11-23T17:00:00.123456+00:00";
  const page = [18, 17, 16, 15, 14].map((id) => ({ id, created_at }));
  const queries = [];
  const client = {
    from(table) {
      assert.equal(table, "jobs");
      const query = [];
      queries.push(query);
      const result = queries.length === 1 ? { data: page } : { count: 3 };
      const builder = { then: (resolve) => resolve(result) };
      for (const method of ["select", "eq", "order", "limit", "gte", "or"]) {
        builder[method] = (...args) => {
          query.push([method, ...args]);
          return builder;
        };
      }
      return builder;
    },
  };
  const saved = process.env.SUPABASE_USER_ID;
  t.after(() => {
    if (saved === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = saved;
  });
  process.env.SUPABASE_USER_ID = "account";
  const { listRecentJobs } = loadTsModule(path.resolve(__dirname, "../../apps/web/lib/data/jobs.ts"), {
    "server-only": {},
    "@/lib/mock/fixtures": {},
    "@/lib/job-feedback": feedback,
    "@/lib/variant": { appVariant: () => "prod" },
    "@/lib/workspaces/scoped": { activeWorkspaceId: async () => "workspace" },
    "@/lib/supabase/server": { supabaseAdmin: () => client },
  });
  const visible = await listRecentJobs(5);
  const numbers = dailyJobNumbers(visible);
  assert.deepEqual(visible.map(({ id }) => numbers.get(id)), [8, 7, 6, 5, 4]);
  assert.deepEqual(queries[0].slice(1), [
    ["eq", "workspace_id", "workspace"],
    ["order", "created_at", { ascending: false }],
    ["order", "id", { ascending: false }],
    ["limit", 5],
  ]);
  assert.deepEqual(queries[1], [
    ["select", "id", { count: "exact", head: true }],
    ["eq", "workspace_id", "workspace"],
    ["gte", "created_at", "2026-11-24T00:00:00+07:00"],
    ["or", `created_at.lt.${created_at},and(created_at.eq.${created_at},id.lt.14)`],
  ]);
});
