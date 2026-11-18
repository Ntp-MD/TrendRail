-- Source connections (source-capability plan, approved 2026-11-18).
--
-- Records workspace-level connection status reported by the local worker so the
-- Search Now picker and the Sources page can show what is actually available.
-- No secret values (keys, cookies, session contents) are stored here.
-- Writes are service-role only: RLS enabled with member read, no authenticated
-- write policies (same pattern as ai_outputs / jobs).

create table public.source_connections (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id    text not null,
  status       text not null check (status in ('connected', 'needs_setup', 'disconnected')),
  setup_kind   text not null,
  connected_at timestamptz,
  updated_at   timestamptz not null default now(),
  unique (workspace_id, source_id)
);

create index if not exists source_connections_ws_idx
  on public.source_connections (workspace_id);

alter table public.source_connections enable row level security;

-- Members read their workspace rows; writes go through service role only.
drop policy if exists "source_connections_ws_read" on public.source_connections;
create policy "source_connections_ws_read" on public.source_connections
  for select to authenticated using (public.is_workspace_member(workspace_id));

create trigger source_connections_touch before update on public.source_connections
  for each row execute function public.touch_updated_at();
