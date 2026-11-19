-- Integration setup (integration-setup design, approved 2026-11-19).
--
-- Two workspace-scoped, service-role-only tables that back the Integrations page
-- setup controls. Both have RLS enabled with no anon or authenticated policies:
-- every read and write goes through server actions and the worker using the
-- service role. key_ciphertext is encrypted at rest and only a masked hint is
-- ever shown to the browser. Append-only: no destructive statements.

create table public.integration_settings (
  workspace_id   uuid,
  source_id      text,
  enabled        boolean default true,
  key_ciphertext text,
  key_hint       text,
  updated_at     timestamptz,
  unique (workspace_id, source_id)
);

alter table public.integration_settings enable row level security;

create table public.integration_setup_requests (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid,
  source_id      text,
  user_id        uuid,
  action         text,
  status         text default 'pending',
  result_message text,
  worker_pid     int,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);

create index if not exists integration_setup_requests_ws_idx
  on public.integration_setup_requests (workspace_id);

alter table public.integration_setup_requests enable row level security;
