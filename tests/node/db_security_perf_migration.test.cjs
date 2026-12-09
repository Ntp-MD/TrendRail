// Source contract for the append-only audit hardening migration (no database
// is contacted). Each block below is a security or query-performance invariant.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const MIGRATION = "supabase/migrations/20261207000000_audit_security_perf_hardening.sql";
const filename = path.resolve(__dirname, "..", "..", MIGRATION);
const sql = fs.readFileSync(filename, "utf8");
const normalized = sql.replace(/\s+/g, " ").trim();

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function functionBody(name) {
  const start = sql.search(new RegExp(`function public\\.${escapeRegExp(name)}\\(`, "i"));
  assert.notEqual(start, -1, `missing function public.${name}`);
  const end = sql.indexOf("$$;", start);
  assert.notEqual(end, -1, `unterminated function public.${name}`);
  return sql.slice(start, end);
}

function policyBody(name) {
  const start = sql.search(
    new RegExp(`create policy "?${escapeRegExp(name)}"?(\\s|$)`, "i"),
  );
  assert.notEqual(start, -1, `missing policy ${name}`);
  const end = sql.indexOf(";", start);
  assert.notEqual(end, -1, `unterminated policy ${name}`);
  return sql.slice(start, end);
}

function includes(value, label = value) {
  assert.ok(normalized.includes(value), `missing: ${label}`);
}

test("migration is append-only and adds no table", () => {
  assert.match(path.basename(MIGRATION), /^2026\d{10}_/);
  const withoutComments = sql
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(withoutComments, /\bcreate\s+table\b/i);
});

test("live views run as invoker and are service-role-only", () => {
  for (const view of ["live_items", "live_source_status"]) {
    assert.match(
      normalized,
      new RegExp(`alter view public\\.${view} set \\(security_invoker = true\\);`, "i"),
    );
    assert.match(
      normalized,
      new RegExp(
        `revoke all on public\\.${view} from public, anon, authenticated;`,
        "i",
      ),
    );
    assert.match(
      normalized,
      new RegExp(`grant select on public\\.${view} to service_role;`, "i"),
    );
  }
});

test("trigger and privileged helper execution is revoked from clients", () => {
  assert.match(functionBody("touch_updated_at"), /set search_path = ''/i);
  includes("revoke all on function public.touch_updated_at() from public, anon, authenticated;");

  for (const signature of [
    "claim_workspace_invite(text, uuid, text)",
    "assert_owned_workspace_limit(uuid, uuid)",
    "assert_shared_workspace_limit(uuid, uuid)",
    "assert_workspace_members_limits(uuid)",
    "provision_workspace()",
    "workspaces_guard()",
    "workspace_members_guard()",
    "workspace_invites_guard()",
    "rail_items_outbox()",
  ]) {
    includes(
      `revoke all on function public.${signature} from public, anon, authenticated;`,
    );
  }
  includes(
    "grant execute on function public.claim_workspace_invite(text, uuid, text) to service_role;",
  );

  for (const signature of [
    "is_workspace_member(uuid)",
    "is_workspace_owner(uuid)",
    "has_workspace_permission(uuid, text)",
    "is_admitted_account(uuid)",
  ]) {
    includes(`revoke all on function public.${signature} from public, anon;`);
    includes(`grant execute on function public.${signature} to authenticated, service_role;`);
  }
});

test("workspace helpers use scalar auth lookups and bind account admission", () => {
  for (const name of [
    "is_workspace_member",
    "is_workspace_owner",
    "has_workspace_permission",
    "is_admitted_account",
    "rail_source_allowed",
  ]) {
    assert.match(
      functionBody(name),
      /\(select auth\.uid\(\)\)/,
      `${name} must use a scalar auth.uid() lookup`,
    );
  }

  assert.match(
    functionBody("is_admitted_account"),
    /p_user = \(select auth\.uid\(\)\)\s+or \(select auth\.role\(\)\) = 'service_role'/i,
  );
});

test("workspace member guard permits cascading workspace deletes", () => {
  const body = functionBody("workspace_members_guard");
  assert.match(
    body,
    /if old\.is_owner and exists \(select 1 from public\.workspaces where id = old\.workspace_id\) then/i,
  );

  for (const message of [
    "workspace_owner_membership_is_immutable",
    "workspace_membership_identity_is_immutable",
    "workspace_owner_transfer_not_allowed",
    "workspace_owner_mismatch",
    "workspace_owner_cannot_be_shared_member",
    "workspace_role_does_not_belong_to_workspace",
  ]) {
    assert.ok(body.includes(message), `guard lost ${message}`);
  }
  assert.ok(body.includes("perform public.assert_shared_workspace_limit(new.user_id, new.workspace_id);"));
});

test("role foreign keys are NO ACTION and workspace children cascade", () => {
  for (const [table, name] of [
    ["workspace_members", "workspace_members_role_id_fkey"],
    ["workspace_invites", "workspace_invites_role_id_fkey"],
  ]) {
    includes(`alter table public.${table} drop constraint if exists ${name};`);
    includes(
      `alter table public.${table} add constraint ${name} foreign key (role_id) references public.workspace_roles (id) on delete no action;`,
    );
  }

  for (const [table, name] of [
    ["integration_settings", "integration_settings_workspace_id_fkey"],
    ["integration_setup_requests", "integration_setup_requests_workspace_id_fkey"],
    ["agent_devices", "agent_devices_workspace_id_fkey"],
    ["agent_pairings", "agent_pairings_workspace_id_fkey"],
  ]) {
    includes(
      `alter table public.${table} add constraint ${name} foreign key (workspace_id) references public.workspaces (id) on delete cascade;`,
    );
  }
  includes(
    "alter table public.agent_access_tokens add constraint agent_access_tokens_device_id_fkey foreign key (device_id) references public.agent_devices (id) on delete cascade;",
  );
});

test("composite primary keys replace the redundant unique constraints", () => {
  includes(
    "alter table public.collector_item_links drop constraint if exists collector_item_links_record_id_item_id_key;",
  );
  includes(
    "alter table public.collector_item_links add constraint collector_item_links_pkey primary key (record_id, item_id);",
  );
  includes(
    "alter table public.integration_settings alter column workspace_id set not null, alter column source_id set not null;",
  );
  includes(
    "alter table public.integration_settings drop constraint if exists integration_settings_workspace_id_source_id_key;",
  );
  includes(
    "alter table public.integration_settings add constraint integration_settings_pkey primary key (workspace_id, source_id);",
  );
});

test("service-role tables and sequences lose client access", () => {
  for (const table of [
    "account_invites",
    "ai_user_monthly_usage",
    "integration_settings",
    "integration_setup_requests",
    "jobs",
    "rail_index_outbox",
    "worker_status",
    "workspace_shares",
  ]) {
    includes(`revoke all on public.${table} from public, anon, authenticated;`);
    includes(
      `grant select, insert, update, delete on public.${table} to service_role;`,
    );
  }

  for (const sequence of ["jobs_id_seq", "rail_index_outbox_id_seq"]) {
    includes(`revoke all on sequence public.${sequence} from public, anon, authenticated;`);
    includes(`grant usage, select on sequence public.${sequence} to service_role;`);
  }
});

test("workspace write policies are split by command", () => {
  const policies = [
    ["workspace_roles", "workspace_roles_owner", "public.is_workspace_owner(workspace_id)"],
    ["workspace_members", "workspace_members_owner", "public.is_workspace_owner(workspace_id)"],
    ["items", "items_ws", "public.has_workspace_permission(workspace_id, 'items.manage')"],
    ["profiles", "profiles_ws", "public.has_workspace_permission(workspace_id, 'sources.manage')"],
    ["keyword_stats", "keyword_stats_ws", "public.has_workspace_permission(workspace_id, 'sources.manage')"],
    ["source_status", "source_status_ws", "public.has_workspace_permission(workspace_id, 'sources.manage')"],
    ["collector_records", "collector_records_ws", "public.has_workspace_permission(workspace_id, 'items.manage')"],
    ["collector_item_links", "collector_item_links_ws", "public.has_workspace_permission(workspace_id, 'items.manage')"],
  ];

  for (const [table, prefix] of policies) {
    includes(`drop policy if exists "${prefix}_write" on public.${table};`);
    for (const command of ["insert", "update", "delete"]) {
      const body = policyBody(`${prefix}_${command}`);
      assert.match(
        body,
        new RegExp(`on public\\.${table}\\s+for ${command} to authenticated`, "i"),
        `${prefix}_${command} must be an authenticated ${command} policy`,
      );
    }
  }
});

test("Rail read policies use scalar auth.uid() and memory writes are split", () => {
  for (const name of ["rail_conversations_member_read", "rail_messages_member_read"]) {
    assert.match(policyBody(name), /account_id = \(select auth\.uid\(\)\)/);
  }
  assert.match(
    policyBody("rail_usage_read"),
    /account_id = \(select auth\.uid\(\)\)/,
  );

  includes("drop policy if exists rail_memory_write on public.rail_memory;");
  includes('drop policy if exists "collector_state_ws_read" on public.collector_state;');
  for (const name of ["rail_memory_read", "rail_memory_insert", "rail_memory_update", "rail_memory_delete"]) {
    const body = policyBody(name);
    assert.match(body, /account_id = \(select auth\.uid\(\)\)/, `${name} must use scalar auth.uid()`);
  }
  assert.match(policyBody("rail_memory_insert"), /for insert to authenticated/i);
  assert.match(policyBody("rail_memory_update"), /for update to authenticated/i);
  assert.match(policyBody("rail_memory_delete"), /for delete to authenticated/i);
});

test("knowledge policies separate anon global reads from authenticated reads", () => {
  includes("drop policy if exists rail_docs_global_read on public.rail_knowledge_documents;");
  includes("drop policy if exists rail_docs_workspace_read on public.rail_knowledge_documents;");
  includes("drop policy if exists rail_chunks_global_read on public.rail_knowledge_chunks;");
  includes("drop policy if exists rail_chunks_workspace_read on public.rail_knowledge_chunks;");

  for (const [name, table] of [
    ["rail_docs_global_read", "rail_knowledge_documents"],
    ["rail_chunks_global_read", "rail_knowledge_chunks"],
  ]) {
    assert.match(policyBody(name), new RegExp(`on public\\.${table}\\s+for select to anon`, "i"));
  }
  for (const [name, table] of [
    ["rail_docs_authenticated_read", "rail_knowledge_documents"],
    ["rail_chunks_authenticated_read", "rail_knowledge_chunks"],
  ]) {
    assert.match(
      policyBody(name),
      new RegExp(`on public\\.${table}\\s+for select to authenticated`, "i"),
    );
  }
});

test("pg_trgm moves to the extensions schema", () => {
  includes("create schema if not exists extensions;");
  includes("grant usage on schema extensions to public, anon, authenticated, service_role;");
  includes("alter extension pg_trgm set schema extensions;");
});

test("Rail RPCs pin the extension path, escape ILIKE patterns and cast dates", () => {
  for (const name of [
    "rail_search_global_knowledge",
    "rail_search_workspace_knowledge",
    "rail_aggregate_workspace_records",
  ]) {
    const body = functionBody(name);
    assert.ok(
      body.includes("set search_path = public, extensions, pg_temp"),
      `${name} must include the extensions schema`,
    );
    assert.ok(body.includes("escape '\\'"), `${name} must set the ILIKE escape`);
    assert.ok(
      body.includes("replace(replace(replace("),
      `${name} must escape backslash, percent and underscore`,
    );
  }

  for (const name of ["rail_search_workspace_knowledge", "rail_aggregate_workspace_records"]) {
    assert.match(functionBody(name), /\(select auth\.uid\(\)\)/);
  }
  const aggregate = functionBody("rail_aggregate_workspace_records");
  assert.ok(aggregate.includes("$5::timestamptz"));
  assert.ok(aggregate.includes("$6::timestamptz"));
});

test("missing FK indexes and the active items index are created", () => {
  const indexes = [
    ["daily_monitor_runs_ws_stage_status_run_idx", "daily_monitor_runs", "workspace_id, stage, status, run_day desc"],
    ["account_invites_claimed_by_idx", "account_invites", "claimed_by"],
    ["collector_item_links_workspace_id_idx", "collector_item_links", "workspace_id"],
    ["market_candidate_decisions_competitor_id_idx", "market_candidate_decisions", "competitor_id"],
    ["workspace_members_role_id_idx", "workspace_members", "role_id"],
    ["workspace_invites_role_id_idx", "workspace_invites", "role_id"],
    ["analysis_revisions_analysis_id_idx", "analysis_revisions", "analysis_id"],
    ["workspace_todos_brief_id_idx", "workspace_todos", "brief_id"],
    ["jobs_device_id_idx", "jobs", "device_id"],
    ["workspaces_owner_id_idx", "workspaces", "owner_id"],
    ["workspace_invites_workspace_id_idx", "workspace_invites", "workspace_id"],
    ["workspace_shares_workspace_id_idx", "workspace_shares", "workspace_id"],
    ["workspace_members_user_id_idx", "workspace_members", "user_id"],
  ];

  for (const [name, table, columns] of indexes) {
    includes(`create index if not exists ${name} on public.${table} (${columns});`);
  }
  includes(
    "create index if not exists items_ws_active_score_idx on public.items (workspace_id, score desc, id) where deleted_at is null and archived_at is null;",
  );
});

test("dead and duplicate indexes are dropped", () => {
  for (const name of [
    "items_feed_idx",
    "items_source_idx",
    "items_published_idx",
    "items_archive_idx",
    "items_trash_idx",
    "items_keyword_key_idx",
    "collector_records_feed_idx",
    "collector_state_due_idx",
    "profiles_ws_idx",
    "source_status_ws_idx",
    "source_connections_ws_idx",
    "ai_outputs_ws_kind_idx",
    "agent_source_connections_device_idx",
  ]) {
    includes(`drop index if exists public.${name};`);
  }
});

/* ------------------------------------------------------------------ */
/* Rail guest quota (`20261209000000_rail_guest_quota.sql`)            */
/* ------------------------------------------------------------------ */

const GUEST_MIGRATION = "supabase/migrations/20261209000000_rail_guest_quota.sql";
const guestSql = fs.readFileSync(
  path.resolve(__dirname, "..", "..", GUEST_MIGRATION),
  "utf8",
);
const guestNormalized = guestSql.replace(/\s+/g, " ").trim();

function guestIncludes(value, label = value) {
  assert.ok(guestNormalized.includes(value), `guest quota missing: ${label}`);
}

function guestFunctionBody(name) {
  const start = guestSql.search(new RegExp(`function public\\.${escapeRegExp(name)}\\(`, "i"));
  assert.notEqual(start, -1, `missing function public.${name}`);
  const end = guestSql.indexOf("$$;", start);
  assert.notEqual(end, -1, `unterminated function public.${name}`);
  return guestSql.slice(start, end);
}

test("rail guest quota table is service-role-only with RLS and no client policies", () => {
  assert.match(path.basename(GUEST_MIGRATION), /^2026\d{10}_rail_guest_quota\.sql$/);
  guestIncludes("create table if not exists public.rail_guest_quota");
  guestIncludes("ip_hash text not null");
  guestIncludes("quota_day date not null");
  guestIncludes("used_count integer not null default 0 check (used_count >= 0)");
  guestIncludes("updated_at timestamptz not null default now()");
  guestIncludes("primary key (ip_hash, quota_day)");
  guestIncludes("alter table public.rail_guest_quota enable row level security;");
  guestIncludes(
    "revoke all on public.rail_guest_quota from public, anon, authenticated;",
  );
  guestIncludes(
    "grant select, insert, update, delete on public.rail_guest_quota to service_role;",
  );
  assert.doesNotMatch(guestSql, /create policy/i, "guest quota must expose no client-facing policies");
  assert.doesNotMatch(
    guestNormalized,
    /grant[^;]*\bto\b[^;]*\b(?:public|anon|authenticated)\b/i,
    "guest quota must never grant client roles access",
  );
});

test("rail guest quota RPC is a security-definer atomic reserve guarded by the clamped limit", () => {
  const body = guestFunctionBody("reserve_rail_guest_quota");

  guestIncludes("create or replace function public.reserve_rail_guest_quota");
  guestIncludes("p_ip_hash text");
  guestIncludes("p_day date");
  guestIncludes("p_limit integer");
  guestIncludes("returns boolean");
  assert.match(body, /security definer/i);
  assert.match(body, /set search_path = public, pg_temp/i);
  assert.match(
    body,
    /least\(greatest\(coalesce\(p_limit, 100\), 1\), 10000\)/,
    "limit must be clamped to 1..10000",
  );
  assert.match(
    body,
    /if p_ip_hash is null or btrim\(p_ip_hash\) = '' then\s+raise exception/i,
    "empty ip hash must raise",
  );
  assert.match(
    body,
    /if p_day is null then\s+raise exception/i,
    "null quota day must raise",
  );
  guestIncludes(
    "on conflict (ip_hash, quota_day) do update set used_count = used_count + 1, updated_at = now() where used_count < v_limit returning used_count",
  );
  assert.match(body, /return v_used_count is not null/i);
  guestIncludes(
    "revoke all on function public.reserve_rail_guest_quota(text, date, integer) from public, anon, authenticated;",
  );
  guestIncludes(
    "grant execute on function public.reserve_rail_guest_quota(text, date, integer) to service_role;",
  );
});
