-- Include market brief history in workspace usage accounting.
-- Local only; append-only replacement of the function from 20261127000000_multi_mode_brain.sql.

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
      'public.market_brief_runs',
      'public.market_candidate_decisions'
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
