create or replace function public.prepare_competitor_url_daily_batch()
returns table (check_day date, selected_targets jsonb)
language plpgsql
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  insert into public.competitor_url_daily_batches as batches (check_day)
    values (today) on conflict on constraint competitor_url_daily_batches_pkey do nothing;
  if found then
    with next_targets as (
      select target.id
      from public.competitor_url_targets target
      join public.competitors competitor
        on competitor.id = target.competitor_id and competitor.workspace_id = target.workspace_id
      join public.workspaces workspace
        on workspace.id = target.workspace_id and workspace.deleted_at is null
      where target.daily_check_enabled and competitor.confirmed
        and exists (
          select 1 from public.competitor_url_observations observation
          where observation.workspace_id = target.workspace_id and observation.target_id = target.id
            and observation.status in ('baseline', 'changed', 'unchanged')
        )
      order by target.last_daily_selection_at asc nulls first, target.id
      limit 4
      for update of target
    ), selected as (
      update public.competitor_url_targets target set last_daily_selection_at = now()
      from next_targets where target.id = next_targets.id
      returning target.id, target.workspace_id
    )
    update public.competitor_url_daily_batches batch
      set selected_targets = (select coalesce(jsonb_agg(to_jsonb(selected)), '[]') from selected)
      where batch.check_day = today;

    delete from public.competitor_url_daily_batches batch where batch.check_day < today - 30;
  end if;
  return query select batch.check_day, batch.selected_targets
    from public.competitor_url_daily_batches batch where batch.check_day = today;
end;
$$;

