-- PostgREST names columns, without an index predicate, in ON CONFLICT.
create unique index workspace_todos_workspace_idempotency_key
  on public.workspace_todos (workspace_id, idempotency_key);
drop index public.workspace_todos_ws_idempotency_idx;

create unique index rail_messages_conversation_idempotency_key
  on public.rail_messages (conversation_id, idempotency_key);
drop index public.rail_messages_conv_idempotency_idx;

alter table public.daily_monitor_runs
  add column attempts smallint not null default 1 check (attempts between 1 and 3);

create or replace function public.claim_daily_monitor_batch(
  p_stage text, p_limit integer default 4, p_active_days integer default 14
) returns table (run_day date, workspace_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  today_bkk date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if p_stage is null or p_stage not in ('collect','brief') then
    raise exception 'invalid monitor stage';
  end if;
  delete from public.daily_monitor_runs r where r.run_day < today_bkk - 30;

  return query
  with candidates as (
    select w.id
    from public.workspaces w
    left join public.daily_monitor_runs r
      on r.workspace_id = w.id and r.run_day = today_bkk and r.stage = p_stage
    where w.deleted_at is null
      and w.last_active_at >= now() - make_interval(days => least(30, greatest(7, coalesce(p_active_days, 14))))
      and (r.workspace_id is null or (r.attempts < 3 and (
        r.status = 'failed' or (r.status = 'running' and r.updated_at < now() - interval '5 minutes')
      )))
      and (p_stage = 'collect' or exists (
        select 1 from public.daily_monitor_runs c where c.workspace_id = w.id
          and c.run_day = today_bkk and c.stage = 'collect' and c.status = 'done'
      ))
    order by coalesce(r.attempts, 0),
      (select max(old.run_day) from public.daily_monitor_runs old
       where old.workspace_id = w.id and old.stage = p_stage and old.status = 'done') nulls first,
      w.last_active_at desc, w.id
    limit least(5, greatest(1, coalesce(p_limit, 4)))
    for update of w skip locked
  )
  insert into public.daily_monitor_runs as existing (run_day, stage, workspace_id, status)
    select today_bkk, p_stage, c.id, 'running' from candidates c
    on conflict on constraint daily_monitor_runs_pkey do update
      set status = 'running', attempts = existing.attempts + 1, detail = ''
      where existing.attempts < 3 and (existing.status = 'failed' or
        (existing.status = 'running' and existing.updated_at < now() - interval '5 minutes'))
    returning existing.run_day, existing.workspace_id;
end;
$$;

-- Complete one previously collected brief, its tasks, and its run in one transaction.
create function public.finish_daily_monitor_brief(
  p_workspace uuid, p_day date, p_snapshot jsonb, p_meta jsonb, p_todos jsonb,
  p_count integer, p_detail text
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  snapshot_id uuid;
  run_status text;
begin
  select r.status into strict run_status from public.daily_monitor_runs r
    where r.workspace_id = p_workspace and r.run_day = p_day and r.stage = 'brief' for update;
  if run_status = 'done' then return; end if;
  if run_status <> 'running' then raise exception 'brief is not claimed'; end if;
  update public.workspace_brief_snapshots set
    origin = 'cron', hero_highlight = p_snapshot->'heroHighlight',
    trend_series = p_snapshot->'trendSeries', news_highlights = p_snapshot->'newsHighlights',
    suggestions = p_snapshot->'suggestions', meta = meta || p_meta
    where workspace_id = p_workspace and brief_date = p_day returning id into strict snapshot_id;
  insert into public.workspace_todos
    (workspace_id, brief_id, title, rationale, priority, source_kind, evidence_urls, idempotency_key)
    select p_workspace, snapshot_id, t->>'title', t->>'rationale', t->>'priority', 'cron',
      array(select jsonb_array_elements_text(t->'evidenceUrls')), 'cron:' || p_day || ':' || (n - 1)
    from jsonb_array_elements(p_todos) with ordinality as tasks(t, n)
    on conflict (workspace_id, idempotency_key) do nothing;
  update public.daily_monitor_runs set status = 'done', signals_count = p_count, detail = p_detail
    where workspace_id = p_workspace and run_day = p_day and stage = 'brief';
end;
$$;
revoke all on function public.finish_daily_monitor_brief(uuid,date,jsonb,jsonb,jsonb,integer,text) from public, anon, authenticated;
grant execute on function public.finish_daily_monitor_brief(uuid,date,jsonb,jsonb,jsonb,integer,text) to service_role;
