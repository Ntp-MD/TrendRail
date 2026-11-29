// Market brief history migration contract: workspace scope, idempotency and RLS.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261129020000_market_brief_runs.sql");

function sql() {
  return fs.readFileSync(MIGRATION, "utf8");
}

test("migration creates workspace-scoped runs with one row per idempotency key", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.market_brief_runs/);
  assert.match(
    text,
    /workspace_id uuid not null references public\.workspaces \(id\) on delete cascade/,
  );
  assert.match(text, /idempotency_key text not null/);
  assert.match(text, /scope_key text not null default ''/);
  assert.match(text, /unique \(workspace_id, idempotency_key\)/);
  assert.match(text, /market_brief_runs_ws_scope_idx[\s\S]*workspace_id, scope_key, created_at desc/);
  assert.match(
    text,
    /market_brief_runs_active_scope_idx[\s\S]*workspace_id, scope_key\)[\s\S]*where status = 'running'/,
  );
  assert.match(text, /status text not null default 'running' check \(status in \('running', 'done', 'failed'\)\)/);
  assert.match(text, /status = 'running' or result is not null/);
});

test("migration enables member read-only RLS and service-role writes", () => {
  const text = sql();
  assert.match(text, /alter table public\.market_brief_runs enable row level security/);
  assert.match(
    text,
    /create policy "market_brief_runs_ws_read"[\s\S]*is_workspace_member\(workspace_id\)/,
  );
  assert.match(
    text,
    /alter table public\.market_candidate_decisions enable row level security/,
  );
  assert.match(
    text,
    /create policy "market_candidate_decisions_ws_read"[\s\S]*is_workspace_member\(workspace_id\)/,
  );
  assert.doesNotMatch(text, /for (insert|update|delete) to authenticated/);
});

test("migration records candidate decisions without a second confirmation source", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.market_candidate_decisions/);
  assert.match(text, /decision text not null check \(decision in \('confirmed', 'dismissed'\)\)/);
  assert.match(text, /unique \(workspace_id, candidate_key\)/);
  assert.match(text, /competitor_id uuid references public\.competitors \(id\) on delete cascade/);
  assert.match(text, /check \(\(decision = 'confirmed'\) = \(competitor_id is not null\)\)/);
});
