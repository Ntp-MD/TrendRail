// Static guard for the append-only integration setup tables migration.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const migration = path.resolve(
  __dirname,
  "..",
  "..",
  "supabase/migrations/20261119010000_integration_setup.sql",
);

test("migration creates both service-role-only setup tables without destructive SQL", () => {
  const sql = fs.readFileSync(migration, "utf8");
  assert.match(sql, /create table public\.integration_settings/i);
  assert.match(sql, /create table public\.integration_setup_requests/i);
  assert.match(
    sql,
    /alter table public\.integration_settings enable row level security/i,
  );
  assert.match(
    sql,
    /alter table public\.integration_setup_requests enable row level security/i,
  );
  assert.match(sql, /unique\s*\(workspace_id, source_id\)/i);
  assert.match(sql, /key_ciphertext/i);
  assert.doesNotMatch(sql, /drop\s+table|delete\s+from|truncate/i);
});
