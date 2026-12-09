// Weekly forecast cache schema: single claim per workspace/week, pending/ready
// contract, and member-only reads with service-only writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261209010000_weekly_forecasts.sql");
const BACKUP = path.join(ROOT, "scripts/backup_supabase.py");

function sql() {
  return fs.readFileSync(MIGRATION, "utf8");
}

test("migration creates one claim per workspace and Monday week", () => {
  const text = sql();
  assert.match(text, /create table if not exists public\.weekly_forecasts/);
  assert.match(text, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(
    text,
    /workspace_id uuid not null references public\.workspaces \(id\) on delete cascade/,
  );
  assert.match(text, /week_start_date date not null/);
  assert.match(text, /extract\(isodow from week_start_date\) = 1/);
  assert.match(text, /unique \(workspace_id, week_start_date\)/);
});

test("migration enforces the pending/ready and seven-day calendar contract", () => {
  const text = sql();
  assert.match(text, /status text not null default 'pending' check \(status in \('pending', 'ready'\)\)/);
  assert.match(text, /calendar_days jsonb not null/);
  assert.match(text, /jsonb_typeof\(calendar_days\) = 'array'/);
  assert.match(text, /jsonb_array_length\(calendar_days\) = 7/);
  assert.match(text, /payload jsonb check \(payload is null or jsonb_typeof\(payload\) = 'object'\)/);
  assert.match(text, /used_llm boolean not null default false/);
  assert.match(text, /llm_provider text,/);
  assert.match(text, /llm_model text,/);
  assert.match(text, /claimed_at timestamptz not null default now\(\)/);
  assert.match(text, /generated_at timestamptz,/);
  assert.match(
    text,
    /\(status = 'pending'[\s\S]*payload is null[\s\S]*generated_at is null[\s\S]*llm_provider is null[\s\S]*llm_model is null\)/,
  );
  assert.match(
    text,
    /\(status = 'ready'[\s\S]*payload is not null[\s\S]*generated_at is not null\)/,
  );
  assert.match(
    text,
    /\(used_llm and llm_provider is not null and llm_model is not null\)[\s\S]*\(not used_llm and llm_provider is null and llm_model is null\)/,
  );
});

test("migration allows member reads only and service-role writes", () => {
  const text = sql();
  assert.match(text, /revoke all on public\.weekly_forecasts from public, anon, authenticated/);
  assert.match(text, /grant select on public\.weekly_forecasts to authenticated/);
  assert.match(
    text,
    /grant select, insert, update on public\.weekly_forecasts to service_role/,
  );
  assert.doesNotMatch(text, /grant (insert|update|delete)[^;]*to authenticated/);
  assert.match(text, /alter table public\.weekly_forecasts enable row level security/);
  assert.match(
    text,
    /create policy "weekly_forecasts_ws_read" on public\.weekly_forecasts[\s\S]*for select to authenticated[\s\S]*using \(public\.is_workspace_member\(workspace_id\)\)/,
  );
  assert.doesNotMatch(text, /for (insert|update|delete) to authenticated/);
});

test("backup registers weekly_forecasts after workspaces and leaves other tables untouched", () => {
  const backup = fs.readFileSync(BACKUP, "utf8");
  const weeklyIndex = backup.indexOf('"weekly_forecasts"');
  assert.notEqual(weeklyIndex, -1);
  assert.ok(weeklyIndex > backup.indexOf('"workspaces"'));
  assert.doesNotMatch(backup, /rail_guest_quota/);
});
