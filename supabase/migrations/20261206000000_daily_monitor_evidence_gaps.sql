-- Persist scan receipt and evidence gaps from the synthesized brief into snapshot meta.
-- Does not touch the applied 20261204010000 delivery migration: replaces only the
-- finish_daily_monitor_brief body via create or replace.
create or replace function public.finish_daily_monitor_brief(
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
    suggestions = p_snapshot->'suggestions', meta = meta || p_meta || jsonb_build_object(
      'scanReceipt', p_snapshot->'scanReceipt',
      'evidenceGaps', coalesce(p_snapshot->'evidenceGaps', '[]'::jsonb)
    )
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
