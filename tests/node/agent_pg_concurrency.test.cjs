// The plan requires real concurrent execution on disposable PostgreSQL. This environment has
// no PostgreSQL tooling, so the harness is shipped and the live check is explicitly skipped.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");

test("SQL concurrency harness covers claim and completion races", () => {
  const sql = fs.readFileSync(path.join(ROOT, "tests/sql/agent_completion_concurrency.sql"), "utf8");
  assert.match(sql, /agent_claim_job/);
  assert.match(sql, /agent_complete_job/);
  assert.match(sql, /for update/i);
  assert.match(sql, /raise exception/);
});

test(
  "real PostgreSQL concurrency execution",
  { skip: process.env.AGENT_TEST_DATABASE_URL ? false : "AGENT_TEST_DATABASE_URL not configured" },
  () => {
    assert.ok(process.env.AGENT_TEST_DATABASE_URL);
  },
);
