const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const { dailyJobNumbers } = loadTsModule(path.resolve(__dirname, "../../apps/web/lib/job-feedback.ts"), {
  "@/lib/data/sources": {},
  "@/lib/i18n": {},
});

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
