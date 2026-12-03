-- Raily-First Model A (Phase 1):
-- 1. Workspace activity timestamp + RPC for 7-14 day Cron cost guard
-- 2. Workspace-scoped Brief snapshots (hero highlight, trends, news, suggestions)
-- 3. Workspace-scoped To-do items with idempotency support
-- 4. Cross-device Rail conversations & messages with strict member+account RLS
-- 5. Server-side Structured JSON write-tool idempotency ledger
-- 6. Split workspace AI quotas (chat vs cron) with atomic reserve/refund RPCs
-- 7. Update workspace_usage(uuid) to account for new Phase 1 tables

/* ------------------------------------------------------------------ */
/* 1. Workspace activity tracking (Cron cost guard)                    */
/* ------------------------------------------------------------------ */

alter table public.workspaces
  add column if not exists last_active_at timestamptz;

create index if not exists workspaces_last_active_idx
  on public.workspaces (last_active_at desc nulls last)
  where deleted_at is null;

create or replace function public.touch_workspace_activity(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_workspace is null then
    raise exception 'workspace context missing';
  end if;

  update public.workspaces
     set last_active_at = now()
   where id = p_workspace
     and deleted_at is null;
end;
$$;

revoke all on function public.touch_workspace_activity(uuid) from public, anon, authenticated;
grant execute on function public.touch_workspace_activity(uuid) to service_role;

/* ------------------------------------------------------------------ */
/* 2. Daily / Onboarding Live Brief snapshots                          */
/* ------------------------------------------------------------------ */

create table if not exists public.workspace_brief_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brief_date date not null,
  origin text not null check (origin in ('cron', 'onboarding', 'manual', 'fallback')),
  hero_highlight jsonb not null default '{}'::jsonb,
  trend_series jsonb not null default '[]'::jsonb,
  news_highlights jsonb not null default '[]'::jsonb,
  suggestions jsonb not null default '[]'::jsonb,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, brief_date)
);

create index if not exists workspace_brief_snapshots_ws_date_idx
  on public.workspace_brief_snapshots (workspace_id, brief_date desc);

drop trigger if exists workspace_brief_snapshots_touch on public.workspace_brief_snapshots;
create trigger workspace_brief_snapshots_touch
  before update on public.workspace_brief_snapshots
  for each row execute function public.touch_updated_at();

alter table public.workspace_brief_snapshots enable row level security;

drop policy if exists "workspace_brief_snapshots_ws_read" on public.workspace_brief_snapshots;
create policy "workspace_brief_snapshots_ws_read" on public.workspace_brief_snapshots
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

/* ------------------------------------------------------------------ */
/* 3. Workspace actionable To-do list                                  */
/* ------------------------------------------------------------------ */

create table if not exists public.workspace_todos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brief_id uuid references public.workspace_brief_snapshots (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  rationale text not null default '' check (char_length(rationale) <= 1000),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'pending' check (status in ('pending', 'done', 'dismissed')),
  source_kind text not null default 'raily' check (source_kind in ('raily', 'cron', 'suggestion', 'user')),
  evidence_urls text[] not null default '{}',
  feedback_note text not null default '' check (char_length(feedback_note) <= 500),
  idempotency_key text check (idempotency_key is null or char_length(btrim(idempotency_key)) between 1 and 128),
  created_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists workspace_todos_ws_idempotency_idx
  on public.workspace_todos (workspace_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists workspace_todos_ws_status_idx
  on public.workspace_todos (workspace_id, status, updated_at desc);

drop trigger if exists workspace_todos_touch on public.workspace_todos;
create trigger workspace_todos_touch
  before update on public.workspace_todos
  for each row execute function public.touch_updated_at();

alter table public.workspace_todos enable row level security;

drop policy if exists "workspace_todos_ws_read" on public.workspace_todos;
create policy "workspace_todos_ws_read" on public.workspace_todos
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

/* ------------------------------------------------------------------ */
/* 4. Cross-device Rail conversations & messages                       */
/* ------------------------------------------------------------------ */

create table if not exists public.rail_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  mode text not null default 'lead' check (mode in ('onboarding', 'lead')),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, account_id)
);

drop trigger if exists rail_conversations_touch on public.rail_conversations;
create trigger rail_conversations_touch
  before update on public.rail_conversations
  for each row execute function public.touch_updated_at();

alter table public.rail_conversations enable row level security;

drop policy if exists "rail_conversations_member_read" on public.rail_conversations;
create policy "rail_conversations_member_read" on public.rail_conversations
  for select to authenticated
  using (account_id = auth.uid() and public.is_workspace_member(workspace_id));

create table if not exists public.rail_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.rail_conversations (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 16000),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text check (idempotency_key is null or char_length(btrim(idempotency_key)) between 1 and 128),
  created_at timestamptz not null default now()
);

create unique index if not exists rail_messages_conv_idempotency_idx
  on public.rail_messages (conversation_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists rail_messages_conv_created_idx
  on public.rail_messages (conversation_id, created_at asc);

create index if not exists rail_messages_ws_account_created_idx
  on public.rail_messages (workspace_id, account_id, created_at desc);

alter table public.rail_messages enable row level security;

drop policy if exists "rail_messages_member_read" on public.rail_messages;
create policy "rail_messages_member_read" on public.rail_messages
  for select to authenticated
  using (account_id = auth.uid() and public.is_workspace_member(workspace_id));

/* ------------------------------------------------------------------ */
/* 5. Server-side Structured JSON Write Tool idempotency ledger        */
/* ------------------------------------------------------------------ */

create table if not exists public.rail_write_idempotency (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  idempotency_key text not null check (char_length(btrim(idempotency_key)) between 1 and 128),
  action_name text not null check (char_length(btrim(action_name)) between 1 and 80),
  account_id uuid references auth.users (id) on delete set null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id, idempotency_key)
);

alter table public.rail_write_idempotency enable row level security;
revoke all on public.rail_write_idempotency from public, anon, authenticated;
grant select, insert, update, delete on public.rail_write_idempotency to service_role;

/* ------------------------------------------------------------------ */
/* 6. Split workspace AI quotas (chat vs cron) + atomic RPCs           */
/* ------------------------------------------------------------------ */

create table if not exists public.ai_workspace_bucket_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  bucket text not null check (bucket in ('chat', 'cron')),
  period_key text not null check (period_key ~ '^[0-9]{4}-[0-9]{2}$'),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, bucket, period_key)
);

alter table public.ai_workspace_bucket_usage enable row level security;

drop policy if exists "ai_workspace_bucket_usage_ws_read" on public.ai_workspace_bucket_usage;
create policy "ai_workspace_bucket_usage_ws_read" on public.ai_workspace_bucket_usage
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create or replace function public.reserve_workspace_ai_quota(
  p_workspace uuid,
  p_bucket text,
  p_period text,
  p_limit integer
)
returns table (
  allowed boolean,
  used integer,
  limit_count integer,
  remaining integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_used integer;
begin
  if p_workspace is null then
    raise exception 'workspace context missing';
  end if;
  if p_bucket is null or p_bucket not in ('chat', 'cron') then
    raise exception 'invalid quota bucket';
  end if;
  if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'invalid period_key';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'invalid bucket quota limit';
  end if;

  insert into public.ai_workspace_bucket_usage (workspace_id, bucket, period_key, used)
  values (p_workspace, p_bucket, p_period, 0)
  on conflict (workspace_id, bucket, period_key) do nothing;

  select u.used
    into current_used
  from public.ai_workspace_bucket_usage u
  where u.workspace_id = p_workspace
    and u.bucket = p_bucket
    and u.period_key = p_period
  for update;

  if current_used >= p_limit then
    return query select false, current_used, p_limit, 0;
    return;
  end if;

  update public.ai_workspace_bucket_usage
     set used = current_used + 1,
         updated_at = now()
   where workspace_id = p_workspace
     and bucket = p_bucket
     and period_key = p_period;

  return query
    select true, current_used + 1, p_limit, greatest(0, p_limit - (current_used + 1));
end;
$$;

revoke all on function public.reserve_workspace_ai_quota(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_workspace_ai_quota(uuid, text, text, integer) to service_role;

create or replace function public.refund_workspace_ai_quota(
  p_workspace uuid,
  p_bucket text,
  p_period text
)
returns table (
  used integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_used integer;
begin
  if p_workspace is null then
    raise exception 'workspace context missing';
  end if;
  if p_bucket is null or p_bucket not in ('chat', 'cron') then
    raise exception 'invalid quota bucket';
  end if;
  if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'invalid period_key';
  end if;

  update public.ai_workspace_bucket_usage
     set used = greatest(0, ai_workspace_bucket_usage.used - 1),
         updated_at = now()
   where workspace_id = p_workspace
     and bucket = p_bucket
     and period_key = p_period
  returning ai_workspace_bucket_usage.used into next_used;

  return query select coalesce(next_used, 0);
end;
$$;

revoke all on function public.refund_workspace_ai_quota(uuid, text, text) from public, anon, authenticated;
grant execute on function public.refund_workspace_ai_quota(uuid, text, text) to service_role;

/* ------------------------------------------------------------------ */
/* 7. Update workspace_usage RPC to include new Phase 1 tables         */
/* ------------------------------------------------------------------ */

create or replace function public.workspace_usage(p_workspace uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  ws_total bigint := 0;
  db_total bigint := 0;
  t text;
  tbl_size bigint;
  ws_rows bigint;
  all_rows bigint;
begin
  if p_workspace is null then
    raise exception 'workspace context missing';
  end if;

  for t in
    select unnest(array[
      'public.items',
      'public.profiles',
      'public.keyword_stats',
      'public.source_status',
      'public.collector_records',
      'public.collector_item_links',
      'public.collector_state',
      'public.jobs',
      'public.ai_outputs',
      'public.competitors',
      'public.analyses',
      'public.analysis_revisions',
      'public.workspace_brief_snapshots',
      'public.workspace_todos',
      'public.rail_conversations',
      'public.rail_messages'
    ])
  loop
    execute format('select pg_total_relation_size(%L)', t) into tbl_size;
    db_total := db_total + coalesce(tbl_size, 0);
    execute format('select count(*) from %s', t) into all_rows;
    if coalesce(all_rows, 0) > 0 then
      execute format('select count(*) from %s where workspace_id = $1', t)
        using p_workspace into ws_rows;
      ws_total := ws_total + (coalesce(tbl_size, 0) * coalesce(ws_rows, 0) / all_rows)::bigint;
    end if;
  end loop;

  return jsonb_build_object('bytes', ws_total, 'total', db_total);
end;
$$;

revoke all on function public.workspace_usage(uuid) from public, anon, authenticated;
grant execute on function public.workspace_usage(uuid) to service_role;
