-- Analysis workbench: workspace-owned analyses with immutable saved revisions.
-- Follows the ai_outputs pattern: RLS member read, service-role writes through the app.
-- The save function is the only way to append a revision so the expected-revision check,
-- append and current-revision advance happen in one transaction.

create table if not exists public.analyses (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  created_by        uuid not null,
  current_revision  integer not null default 0 check (current_revision >= 0),
  origin            text not null default 'manual' check (origin in ('manual', 'file_import')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists analyses_workspace_idx
  on public.analyses (workspace_id, updated_at desc);

create table if not exists public.analysis_revisions (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  analysis_id   uuid not null references public.analyses (id) on delete cascade,
  revision      integer not null check (revision >= 1),
  document      jsonb not null default '{}'::jsonb,
  request_id    text,
  created_by    uuid not null,
  created_at    timestamptz not null default now(),
  unique (workspace_id, analysis_id, revision)
);

create index if not exists analysis_revisions_ws_idx
  on public.analysis_revisions (workspace_id, analysis_id, revision desc);

-- A retry of a confirmed import reuses its request id and writes once.
create unique index if not exists analysis_revisions_request_idx
  on public.analysis_revisions (workspace_id, request_id)
  where request_id is not null;

alter table public.analyses enable row level security;
alter table public.analysis_revisions enable row level security;

drop policy if exists "analyses_ws_read" on public.analyses;
create policy "analyses_ws_read" on public.analyses
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "analysis_revisions_ws_read" on public.analysis_revisions;
create policy "analysis_revisions_ws_read" on public.analysis_revisions
  for select to authenticated using (public.is_workspace_member(workspace_id));

create trigger analyses_touch before update on public.analyses
  for each row execute function public.touch_updated_at();

-- Append one revision only when the editor's expected revision still matches.
-- A replayed request id returns the stored revision without writing again.
create or replace function public.save_analysis_revision(
  p_workspace         uuid,
  p_analysis          uuid,
  p_expected_revision integer,
  p_document          jsonb,
  p_request_id        text default null,
  p_user              uuid default auth.uid()
) returns table (revision integer, replay boolean, conflict boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_row   public.analyses%rowtype;
  next_revision integer;
begin
  if p_request_id is not null then
    select r.revision into next_revision
      from public.analysis_revisions r
     where r.workspace_id = p_workspace and r.request_id = p_request_id;
    if found then
      return query select next_revision, true, false;
      return;
    end if;
  end if;

  select * into current_row
    from public.analyses
   where id = p_analysis and workspace_id = p_workspace
   for update;
  if not found then
    raise exception 'analysis_not_found' using errcode = 'P0001';
  end if;

  if current_row.current_revision <> p_expected_revision then
    return query select current_row.current_revision, false, true;
    return;
  end if;

  next_revision := p_expected_revision + 1;
  insert into public.analysis_revisions
    (workspace_id, analysis_id, revision, document, request_id, created_by)
  values
    (p_workspace, p_analysis, next_revision, p_document, p_request_id, p_user);

  update public.analyses
     set current_revision = next_revision, updated_at = now()
   where id = p_analysis and workspace_id = p_workspace;

  return query select next_revision, false, false;
end;
$$;

revoke all on function public.save_analysis_revision(
  uuid, uuid, integer, jsonb, text, uuid
) from public;
revoke all on function public.save_analysis_revision(
  uuid, uuid, integer, jsonb, text, uuid
) from anon, authenticated;
grant execute on function public.save_analysis_revision(
  uuid, uuid, integer, jsonb, text, uuid
) to service_role;
