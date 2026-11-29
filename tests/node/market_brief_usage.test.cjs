// Workspace usage must count the market brief history tables.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const MIGRATION = path.resolve(
  __dirname,
  "..",
  "..",
  "supabase/migrations/20261129030000_market_brief_usage.sql",
);

test("workspace usage counts the market brief run and decision tables", () => {
  const text = fs.readFileSync(MIGRATION, "utf8");
  assert.match(text, /create or replace function public\.workspace_usage/);
  assert.match(text, /'public\.market_brief_runs'/);
  assert.match(text, /'public\.market_candidate_decisions'/);
  assert.match(text, /security definer/);
  assert.match(text, /set search_path = public, pg_temp/);
  assert.match(text, /revoke all on function public\.workspace_usage\(uuid\) from public, anon, authenticated/);
  assert.match(text, /grant execute on function public\.workspace_usage\(uuid\) to service_role/);
});
