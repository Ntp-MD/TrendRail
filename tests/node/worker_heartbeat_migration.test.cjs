// Static guard for the append-only per-worker heartbeat migration.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const migration = path.resolve(
  __dirname,
  "..",
  "..",
  "supabase/migrations/20261119000000_worker_heartbeats.sql",
);

test("migration adds both worker rows without destructive SQL", () => {
  const sql = fs.readFileSync(migration, "utf8");
  assert.match(sql, /insert into public\.worker_status\s*\(id, last_seen, note\)/i);
  assert.match(sql, /values\s*\(\s*1\s*,/);
  assert.match(sql, /values\s*\(\s*2\s*,/);
  assert.match(sql, /on conflict \(id\) do update/i);
  assert.doesNotMatch(sql, /drop\s+table|delete\s+from|truncate/i);
});

test("each worker writes its own heartbeat row", () => {
  const node = fs.readFileSync(path.resolve(__dirname, "..", "..", "apps/worker/src/index.ts"), "utf8");
  const python = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "backend/collectors/worker.py"),
    "utf8",
  );
  assert.match(node, /id:\s*1/);
  assert.match(node, /note:\s*"node"/);
  assert.match(python, /"id":\s*2/);
  assert.match(python, /"note":\s*"python"/);
});
