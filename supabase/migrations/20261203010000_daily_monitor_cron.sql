-- Daily Monitor Split Cron (Phase 4):
-- 1. Track batched collect/brief runs per workspace & Bangkok day (idempotent)
-- 2. Atomic batch claim RPC enforcing active-workspace window (7-14d) & <= 5 per batch

create table if not exists public.daily_monitor_runs (
  run_day date not null,
  stage text not null check (stage in ('collect', 'brief')),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  status text not null check (status in ('queued', 'running', 'done', 'skipped_inactive', 'skipped_quota', 'failed')),
  signals_count integer not null default 0 check (signals_count >= 0),
  detail text not null default '' check (char_length(detail) <= 500),
  updated_at timestamptz not null default now(),
  primary key (run_day, stage, workspace_id)
);

drop trigger if exists daily_monitor_runs_touch on public.daily_monitor_runs;
create trigger daily_monitor_runs_touch
  before update on public.daily_monitor_runs
  for each row execute function public.touch_updated_at();

alter table public.daily_monitor_runs enable row level security;
revoke all on public.daily_monitor_runs from public, anon, authenticated;
grant select, insert, update, delete on public.daily_monitor_runs to service_role;

create or replace function public.claim_daily_monitor_batch(
  p_stage text,
  p_limit integer default 4,
  p_active_days integer default 14
)
returns table (
  run_day date,
  workspace_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 4), 1), 5);
  v_days integer := least(greatest(coalesce(p_active_days, 14), 7), 30);
  v_day date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if p_stage is null or p_stage not in ('collect', 'brief') then
    raise exception 'invalid monitor stage';
  end if;

  delete from public.daily_monitor_runs r
   where r.run_day < v_day - 30;

  return query
  with eligible as (
    select w.id as workspace_id
    from public.workspaces w
    where w.deleted_at is null
      and w.last_active_at is not null
      and w.last_active_at >= now() - make_interval(days => v_days)
      and not exists (
        select 1
        from public.daily_monitor_runs existing
        where existing.run_day = v_day
          and existing.stage = p_stage
          and existing.workspace_id = w.id
      )
      and (
        p_stage <> 'brief'
        or exists (
          select 1
          from public.daily_monitor_runs collected
          where collected.run_day = v_day
            and collected.stage = 'collect'
            and collected.workspace_id = w.id
            and collected.status = 'done'
        )
      )
    order by w.last_active_at desc, w.id
    limit v_limit
  ),
  inserted as (
    insert into public.daily_monitor_runs (run_day, stage, workspace_id, status)
    select v_day, p_stage, e.workspace_id, 'running'
    from eligible e
    on conflict (run_day, stage, workspace_id) do nothing
    returning daily_monitor_runs.run_day, daily_monitor_runs.workspace_id
  )
  select i.run_day, i.workspace_id from inserted i;
end;
$$;

revoke all on function public.claim_daily_monitor_batch(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_daily_monitor_batch(text, integer, integer) to service_role;
