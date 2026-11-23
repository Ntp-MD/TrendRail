// The workspace hard-delete migration must turn every workspace_id foreign key
// into an ON DELETE CASCADE, so one DELETE on workspaces removes all child rows.
// This is a source contract test: no database is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const MIGRATION = "supabase/migrations/20261123000000_workspace_delete_cascade.sql";
const TABLES = [
  "items",
  "profiles",
  "keyword_stats",
  "source_status",
  "collector_records",
  "collector_item_links",
  "collector_state",
  "jobs",
];

const filename = path.resolve(__dirname, "..", "..", MIGRATION);

function constraintLines(sql, table) {
  return sql
    .split("\n")
    .filter((line) => line.includes(`public.${table}`) && line.includes("constraint"));
}

test("migration filename follows the append-only convention", () => {
  assert.match(path.basename(MIGRATION), /^2026\d{10}_/);
});

test("migration drops and re-adds every workspace_id FK as ON DELETE CASCADE", () => {
  const sql = fs.readFileSync(filename, "utf8");
  for (const table of TABLES) {
    const lines = constraintLines(sql, table);
    assert.ok(
      lines.some((line) => /drop constraint/i.test(line)),
      `${table}: expected a DROP CONSTRAINT`,
    );
    assert.ok(
      lines.some((line) => /add constraint/i.test(line) && /on delete cascade/i.test(line)),
      `${table}: expected ADD CONSTRAINT ... ON DELETE CASCADE`,
    );
    assert.ok(
      lines.every((line) => !/on delete restrict/i.test(line)),
      `${table}: ON DELETE RESTRICT must be gone`,
    );
  }
});
