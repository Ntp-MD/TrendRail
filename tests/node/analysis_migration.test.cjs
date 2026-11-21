// Analysis workbench migration contract: workspace scope, atomic revision save, idempotency.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261121000000_analysis_workbench.sql");

function sql() {
  return fs.readFileSync(MIGRATION, "utf8");
}

test("migration creates workspace-scoped analyses and revisions", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.analyses/);
  assert.match(text, /create table if not exists public\.analysis_revisions/);
  assert.match(text, /workspace_id\s+uuid not null references public\.workspaces/);
  assert.match(text, /analysis_id\s+uuid not null references public\.analyses/);
  assert.match(text, /unique \(workspace_id, analysis_id, revision\)/);
});

test("migration enables RLS with member read only", () => {
  const text = sql();
  assert.match(text, /alter table public\.analyses enable row level security/);
  assert.match(text, /alter table public\.analysis_revisions enable row level security/);
  assert.match(text, /create policy "analyses_ws_read"[\s\S]*is_workspace_member\(workspace_id\)/);
  assert.match(
    text,
    /create policy "analysis_revisions_ws_read"[\s\S]*is_workspace_member\(workspace_id\)/,
  );
});

test("save function fences workspace and expected revision in one transaction", () => {
  const text = sql();
  assert.match(text, /create or replace function public\.save_analysis_revision/);
  assert.match(text, /security definer/);
  assert.match(text, /set search_path = public, pg_temp/);
  assert.match(text, /for update/);
  assert.match(
    text,
    /current_row\.current_revision <> p_expected_revision[\s\S]*return query select current_row\.current_revision, false, true/,
  );
  assert.match(text, /insert into public\.analysis_revisions/);
  assert.match(text, /update public\.analyses\s+set current_revision/);
});

test("save function replays a request id without writing again", () => {
  const text = sql();
  assert.match(text, /p_request_id/);
  assert.match(text, /create unique index if not exists analysis_revisions_request_idx/);
  assert.match(text, /return query select next_revision, true, false/);
  assert.match(text, /where r\.workspace_id = p_workspace and r\.request_id = p_request_id/);
});

test("save function is service-role only", () => {
  const text = sql();
  assert.match(text, /revoke all on function public\.save_analysis_revision/);
  assert.match(text, /grant execute on function public\.save_analysis_revision[\s\S]*to service_role/);
});
