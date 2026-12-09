-- Weekly forecasts: one service-owned claim per workspace and Bangkok week.
-- A claimed (pending) row reserves the week; the service later marks it
-- ready with the generated payload. Weather enrichment is deferred to
-- later gated work and intentionally has no columns here.

create table if not exists public.weekly_forecasts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  week_start_date date not null check (extract(isodow from week_start_date) = 1),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  calendar_days jsonb not null check (
    jsonb_typeof(calendar_days) = 'array'
    and jsonb_array_length(calendar_days) = 7
  ),
  payload jsonb check (payload is null or jsonb_typeof(payload) = 'object'),
  used_llm boolean not null default false,
  llm_provider text,
  llm_model text,
  claimed_at timestamptz not null default now(),
  generated_at timestamptz,
  unique (workspace_id, week_start_date),
  check (
    (status = 'pending'
      and payload is null
      and generated_at is null
      and llm_provider is null
      and llm_model is null)
    or
    (status = 'ready'
      and payload is not null
      and generated_at is not null)
  ),
  check (
    (used_llm and llm_provider is not null and llm_model is not null)
    or (not used_llm and llm_provider is null and llm_model is null)
  )
);

alter table public.weekly_forecasts enable row level security;

drop policy if exists "weekly_forecasts_ws_read" on public.weekly_forecasts;
create policy "weekly_forecasts_ws_read" on public.weekly_forecasts
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

revoke all on public.weekly_forecasts from public, anon, authenticated;
grant select on public.weekly_forecasts to authenticated;
grant select, insert, update on public.weekly_forecasts to service_role;
