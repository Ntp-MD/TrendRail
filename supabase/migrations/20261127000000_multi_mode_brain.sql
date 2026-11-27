-- Multi-Mode Brain (Phase 0 + Phase 1):
-- 1. Workspace-scoped competitors table + backfill from existing business profiles
-- 2. Monthly per-user free-trial AI quota table + atomic reserve/refund RPCs
-- 3. Update workspace_usage(uuid) to account for competitors, analyses, analysis_revisions

/* ------------------------------------------------------------------ */
/* 1. Workspace competitors (first-class entities + profile backfill)  */
/* ------------------------------------------------------------------ */

create table if not exists public.competitors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  name_key text generated always as (lower(btrim(name))) stored,
  aliases text[] not null default '{}',
  urls text[] not null default '{}',
  category text not null default '',
  notes text not null default '',
  confirmed boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name_key)
);

create index if not exists competitors_ws_created_idx
  on public.competitors (workspace_id, created_at desc);

drop trigger if exists competitors_touch_updated_at on public.competitors;
create trigger competitors_touch_updated_at
  before update on public.competitors
  for each row execute function public.touch_updated_at();

alter table public.competitors enable row level security;

drop policy if exists "competitors_ws_read" on public.competitors;
create policy "competitors_ws_read" on public.competitors
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- Idempotent backfill from business profile free-text competitors field (unconfirmed until reviewed).
insert into public.competitors (workspace_id, name, confirmed)
select distinct
  a.workspace_id,
  left(btrim(part), 120) as name,
  false as confirmed
from public.ai_outputs a
cross join lateral regexp_split_to_table(coalesce(a.payload->>'competitors', ''), E'[,;\\n|]+') as part
where a.kind = 'profile'
  and a.workspace_id is not null
  and char_length(btrim(part)) between 1 and 120
on conflict (workspace_id, name_key) do nothing;

/* ------------------------------------------------------------------ */
/* 2. Monthly per-user AI free-trial quota + atomic reserve/refund    */
/* ------------------------------------------------------------------ */

create table if not exists public.ai_user_monthly_usage (
  user_id uuid not null,
  period_key text not null check (period_key ~ '^[0-9]{4}-[0-9]{2}$'),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, period_key)
);

alter table public.ai_user_monthly_usage enable row level security;

-- Atomic single-transaction reservation; guarantees concurrent requests cannot overspend the monthly limit.
create or replace function public.reserve_ai_monthly_quota(
  p_user uuid,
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
  if p_user is null then
    raise exception 'user context missing';
  end if;
  if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'invalid period_key';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'invalid monthly quota limit';
  end if;

  insert into public.ai_user_monthly_usage (user_id, period_key, used)
  values (p_user, p_period, 0)
  on conflict (user_id, period_key) do nothing;

  select u.used
    into current_used
  from public.ai_user_monthly_usage u
  where u.user_id = p_user
    and u.period_key = p_period
  for update;

  if current_used >= p_limit then
    return query select false, current_used, p_limit, 0;
    return;
  end if;

  update public.ai_user_monthly_usage
     set used = current_used + 1,
         updated_at = now()
   where user_id = p_user
     and period_key = p_period;

  return query
    select true, current_used + 1, p_limit, greatest(0, p_limit - (current_used + 1));
end;
$$;

revoke all on function public.reserve_ai_monthly_quota(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_ai_monthly_quota(uuid, text, integer) to service_role;

-- Atomic refund when a reserved provider call fails or falls back locally.
create or replace function public.refund_ai_monthly_quota(
  p_user uuid,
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
  if p_user is null then
    raise exception 'user context missing';
  end if;
  if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'invalid period_key';
  end if;

  update public.ai_user_monthly_usage
     set used = greatest(0, ai_user_monthly_usage.used - 1),
         updated_at = now()
   where user_id = p_user
     and period_key = p_period
  returning ai_user_monthly_usage.used into next_used;

  return query select coalesce(next_used, 0);
end;
$$;

revoke all on function public.refund_ai_monthly_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_ai_monthly_quota(uuid, text) to service_role;

/* ------------------------------------------------------------------ */
/* 3. Workspace usage RPC covering competitors & analyses tables       */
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
      'public.analysis_revisions'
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
