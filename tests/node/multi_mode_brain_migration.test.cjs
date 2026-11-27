// Migration contract for Multi-Mode Brain schema (competitors + monthly per-user quota).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261127000000_multi_mode_brain.sql");

function sql() {
  return fs.readFileSync(MIGRATION, "utf8");
}

test("migration creates workspace-scoped competitors table with cascade delete and backfill", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.competitors/);
  assert.match(text, /workspace_id\s+uuid not null references public\.workspaces \(id\) on delete cascade/);
  assert.match(text, /unique \(workspace_id, name_key\)/);
  assert.match(text, /alter table public\.competitors enable row level security/);
  assert.match(text, /create policy "competitors_ws_read"[\s\S]*is_workspace_member\(workspace_id\)/);
  assert.match(text, /insert into public\.competitors[\s\S]*regexp_split_to_table/);
});

test("migration creates monthly per-user usage table and service-role-only atomic RPCs", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.ai_user_monthly_usage/);
  assert.match(text, /primary key \(user_id, period_key\)/);
  assert.match(text, /alter table public\.ai_user_monthly_usage enable row level security/);

  for (const fn of ["reserve_ai_monthly_quota", "refund_ai_monthly_quota", "workspace_usage"]) {
    assert.match(text, new RegExp(`create or replace function public\\.${fn}`));
    assert.match(
      text,
      new RegExp(`revoke all on function public\\.${fn}[^;]*from public, anon, authenticated`),
    );
    assert.match(
      text,
      new RegExp(`grant execute on function public\\.${fn}[^;]*to service_role`),
    );
  }
  assert.match(text, /for update/);
  assert.match(text, /set search_path = public, pg_temp/);
});

test("workspace_usage accounts for competitors, analyses, and analysis_revisions", () => {
  const text = sql();
  assert.match(text, /'public\.competitors'/);
  assert.match(text, /'public\.analyses'/);
  assert.match(text, /'public\.analysis_revisions'/);
});
