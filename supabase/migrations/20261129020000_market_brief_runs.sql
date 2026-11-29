-- Market brief history (approved locally 2026-11-29; not applied to production).
--
-- One row per user-started check. The idempotency key lets a double-click, retry or
-- parallel tab reuse the claimed run instead of repeating provider calls.
-- Writes come from the service role; workspace members may read.

create table if not exists public.market_brief_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  scope_key text not null default '' check (char_length(scope_key) <= 128),
  subject text not null default '' check (char_length(subject) <= 256),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  request jsonb not null default '{}'::jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key),
  check (status = 'running' or result is not null)
);

create index if not exists market_brief_runs_ws_created_idx
  on public.market_brief_runs (workspace_id, created_at desc);

create index if not exists market_brief_runs_ws_scope_idx
  on public.market_brief_runs (workspace_id, scope_key, created_at desc);

-- One active run per workspace and scope: a second tab cannot spend calls on the same check.
create unique index if not exists market_brief_runs_active_scope_idx
  on public.market_brief_runs (workspace_id, scope_key)
  where status = 'running';

drop trigger if exists market_brief_runs_touch on public.market_brief_runs;
create trigger market_brief_runs_touch
  before update on public.market_brief_runs
  for each row execute function public.touch_updated_at();

alter table public.market_brief_runs enable row level security;

drop policy if exists "market_brief_runs_ws_read" on public.market_brief_runs;
create policy "market_brief_runs_ws_read" on public.market_brief_runs
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Candidate decisions record dismissals without duplicating the competitor registry.
-- A confirmed decision links the registry row; a dismissal suppresses the candidate.
create table if not exists public.market_candidate_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  candidate_key text not null check (char_length(btrim(candidate_key)) between 1 and 200),
  name text not null default '' check (char_length(name) <= 120),
  url text not null default '' check (char_length(url) <= 2048),
  decision text not null check (decision in ('confirmed', 'dismissed')),
  competitor_id uuid references public.competitors (id) on delete cascade,
  decided_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, candidate_key),
  check ((decision = 'confirmed') = (competitor_id is not null))
);

create index if not exists market_candidate_decisions_ws_idx
  on public.market_candidate_decisions (workspace_id, decision, updated_at desc);

drop trigger if exists market_candidate_decisions_touch on public.market_candidate_decisions;
create trigger market_candidate_decisions_touch
  before update on public.market_candidate_decisions
  for each row execute function public.touch_updated_at();

alter table public.market_candidate_decisions enable row level security;

drop policy if exists "market_candidate_decisions_ws_read" on public.market_candidate_decisions;
create policy "market_candidate_decisions_ws_read" on public.market_candidate_decisions
  for select to authenticated using (public.is_workspace_member(workspace_id));
