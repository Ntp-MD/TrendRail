// Static review guard for the workspace migration (SQL itself is applied manually).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const file = path.resolve(__dirname, "..", "..", "supabase/migrations/20261115000000_workspaces.sql");
const sql = fs.readFileSync(file, "utf8");

function has(pattern) {
  assert.match(sql, pattern);
}

test("migration is non-destructive", () => {
  assert.doesNotMatch(sql, /drop\s+table\s+public\.(items|profiles|jobs|collector_records)/i);
  has(/restore from the pre-migration backup/i);
});

test("invite-auth migration adds nullable email and claim columns", () => {
  const inviteSql = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "supabase/migrations/20261115000200_invite_auth.sql"),
    "utf8",
  );
  assert.match(inviteSql, /alter table public\.account_invites alter column email drop not null/i);
  assert.match(inviteSql, /claimed_by uuid references auth\.users/i);
  assert.match(inviteSql, /claimed_at timestamptz/i);
});

test("core workspace tables and invite tables exist", () => {
  for (const table of [
    "workspaces",
    "workspace_roles",
    "workspace_members",
    "workspace_invites",
    "account_invites",
  ]) {
    has(new RegExp(`create table if not exists public\\.${table}`, "i"));
    has(new RegExp(`alter table public\\.${table}\\s+enable row level security`, "i"));
  }
});

test("owner is unique and member roles are validated", () => {
  has(/create unique index if not exists workspace_one_owner_idx/i);
  has(/workspace_roles_permissions_check/i);
  has(/workspace_role_does_not_belong_to_workspace/i);
  has(/workspace_owner_cannot_be_shared_member/i);
  has(/workspace_owner_transfer_not_allowed/i);
});

test("all data tables gain a backfilled workspace_id and NOT NULL", () => {
  const tables = [
    "items",
    "profiles",
    "keyword_stats",
    "source_status",
    "collector_records",
    "collector_item_links",
    "collector_state",
    "jobs",
  ];
  for (const table of tables) {
    has(new RegExp(`alter table public\\.${table}\\s+add column if not exists workspace_id`, "i"));
    has(new RegExp(`alter table public\\.${table}\\s+alter column workspace_id set not null`, "i"));
    has(new RegExp(`update public\\.${table}`, "i"));
  }
  has(/insert into public\.workspaces \(name, slug, owner_id\)/i);
  has(/workspace backfill incomplete/i);
});

test("limits are enforced transactionally in SQL", () => {
  has(/assert_owned_workspace_limit/i);
  has(/assert_shared_workspace_limit/i);
  has(/workspace_limit_owned/i);
  has(/workspace_limit_shared/i);
  has(/workspace_insert_must_be_active/i);
  has(/before insert or update on public\.workspaces/i);
  has(/before insert or update or delete on public\.workspace_members/i);
});

test("share links are hashed, scoped, expiring and service-role-only", () => {
  const shareSql = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "supabase/migrations/20261115000100_workspace_shares.sql"),
    "utf8",
  );
  assert.match(shareSql, /create table if not exists public\.workspace_shares/i);
  assert.match(shareSql, /token_hash\s+text not null unique/i);
  assert.match(shareSql, /keyword_scope\s+text\[\]/i);
  assert.match(shareSql, /expires_at\s+timestamptz not null/i);
  assert.match(shareSql, /allow_downloads boolean not null default false/i);
  assert.match(shareSql, /enable row level security/i);
  assert.doesNotMatch(shareSql, /create policy/i);
});

test("RLS is workspace-membership based for data tables", () => {
  for (const table of ["items", "profiles", "keyword_stats", "source_status"]) {
    has(new RegExp(`create policy "${table}_ws_read"`, "i"));
    has(new RegExp(`is_workspace_member\\(workspace_id\\)`, "i"));
  }
  has(/drop policy if exists "own items"/i);
  has(/has_workspace_permission\(workspace_id, 'items\.manage'\)/i);
  has(/jobs stay service-role only/i);
});
