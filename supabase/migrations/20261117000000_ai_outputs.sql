-- AI outputs (Phase 0, approved 2026-11-17).
--
-- Stores LLM results per workspace so regeneration upserts the same row.
-- kind: conclusion | content | plan counts toward quota; usage tracks daily LLM calls.
-- scope_key per kind:
--   conclusion = keyword/days fingerprint + date
--   content    = item id + style + format
--   plan       = plan id
--   usage      = date (YYYY-MM-DD)
-- Writes are service-role only (same pattern as jobs/worker_status):
-- RLS enabled with member read only, no authenticated write policies.

create table if not exists public.ai_outputs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind         text not null check (kind in ('conclusion', 'content', 'plan', 'usage')),
  scope_key    text not null check (length(btrim(scope_key)) between 1 and 512),
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, kind, scope_key)
);

create index if not exists ai_outputs_ws_kind_idx on public.ai_outputs (workspace_id, kind);

alter table public.ai_outputs enable row level security;

-- Members read their workspace rows; writes go through service role only.
drop policy if exists "ai_outputs_ws_read" on public.ai_outputs;
create policy "ai_outputs_ws_read" on public.ai_outputs
  for select to authenticated using (public.is_workspace_member(workspace_id));

create trigger ai_outputs_touch before update on public.ai_outputs
  for each row execute function public.touch_updated_at();
