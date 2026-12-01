-- Overview Stage 2 known-URL manual pilot (approved locally 2026-12-01; NOT applied to production).
--
-- Targets are confirmed-competitor pages with one named offer field. Observations are
-- append-only history except for the running row that the service finalizes. Writes come
-- from the service role after requireWorkspacePermission("collect.run"); members may read.

create unique index if not exists competitors_workspace_id_id_idx
  on public.competitors (workspace_id, id);

create table if not exists public.competitor_url_targets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  competitor_id uuid not null,
  url text not null check (char_length(url) between 1 and 2048),
  canonical_url text not null check (char_length(canonical_url) between 1 and 2048),
  offer_key text not null check (char_length(offer_key) between 1 and 120),
  offer_label text not null check (char_length(offer_label) between 1 and 160),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, competitor_id, canonical_url, offer_key),
  unique (workspace_id, id),
  foreign key (workspace_id, competitor_id)
    references public.competitors (workspace_id, id) on delete cascade
);

create index if not exists competitor_url_targets_ws_competitor_idx
  on public.competitor_url_targets (workspace_id, competitor_id, updated_at desc);

drop trigger if exists competitor_url_targets_touch on public.competitor_url_targets;
create trigger competitor_url_targets_touch
  before update on public.competitor_url_targets
  for each row execute function public.touch_updated_at();

alter table public.competitor_url_targets enable row level security;

drop policy if exists "competitor_url_targets_ws_read" on public.competitor_url_targets;
create policy "competitor_url_targets_ws_read" on public.competitor_url_targets
  for select to authenticated using (public.is_workspace_member(workspace_id));

create table if not exists public.competitor_url_observations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  target_id uuid not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  status text not null default 'running' check (
    status in (
      'running',
      'baseline',
      'changed',
      'unchanged',
      'failed',
      'ambiguous',
      'unsupported',
      'read_failed',
      'field_not_found'
    )
  ),
  comparable_value numeric(12, 2),
  currency text not null default 'THB' check (char_length(currency) = 3),
  excerpt text not null default '' check (char_length(excerpt) <= 500),
  canonical_url text not null default '' check (char_length(canonical_url) <= 2048),
  http_status integer,
  previous_observation_id uuid,
  fetch_outcome text not null default '' check (char_length(fetch_outcome) <= 120),
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key),
  foreign key (workspace_id, target_id)
    references public.competitor_url_targets (workspace_id, id) on delete cascade,
  check (
    status = 'running'
    or (status in ('baseline', 'changed', 'unchanged') and comparable_value is not null)
    or (
      status in ('failed', 'ambiguous', 'unsupported', 'read_failed', 'field_not_found')
      and comparable_value is null
    )
  )
);

create index if not exists competitor_url_observations_ws_target_idx
  on public.competitor_url_observations (workspace_id, target_id, checked_at desc);

-- One active check per target. A second tab cannot spend a fetch on the same target.
create unique index if not exists competitor_url_observations_active_target_idx
  on public.competitor_url_observations (workspace_id, target_id)
  where status = 'running';

drop trigger if exists competitor_url_observations_touch on public.competitor_url_observations;
create trigger competitor_url_observations_touch
  before update on public.competitor_url_observations
  for each row execute function public.touch_updated_at();

alter table public.competitor_url_observations enable row level security;

drop policy if exists "competitor_url_observations_ws_read" on public.competitor_url_observations;
create policy "competitor_url_observations_ws_read" on public.competitor_url_observations
  for select to authenticated using (public.is_workspace_member(workspace_id));

revoke all on public.competitor_url_targets, public.competitor_url_observations
  from public, anon, authenticated;
grant select on public.competitor_url_targets, public.competitor_url_observations
  to authenticated;
grant select, insert, update on public.competitor_url_targets, public.competitor_url_observations
  to service_role;
