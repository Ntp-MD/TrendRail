create function public.archive_source_counts(p_workspace uuid)
returns table(source text, item_count bigint)
language sql stable security invoker set search_path = ''
as $$
  select i.source::text, count(*)
  from public.items i
  where i.workspace_id = p_workspace and i.archived_at is not null and i.deleted_at is null
  group by i.source
$$;
revoke all on function public.archive_source_counts(uuid) from public, anon, authenticated;
grant execute on function public.archive_source_counts(uuid) to service_role;
