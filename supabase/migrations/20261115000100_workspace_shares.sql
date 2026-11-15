-- Client share links (Phase 5, draft; apply with the workspaces migration).
--
-- A share link is an unlisted, revocable, read-only window into one workspace, optionally
-- limited to a keyword set. Tokens are stored hashed; only the prod app (service role) may
-- read this table, so no authenticated/anon policies are created.

create table if not exists public.workspace_shares (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  token_hash     text not null unique,
  keyword_scope  text[] not null default '{}',
  expires_at     timestamptz not null,
  allow_downloads boolean not null default false,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  revoked_at     timestamptz,
  last_viewed_at timestamptz,
  view_count     integer not null default 0,
  check (view_count >= 0)
);

create index if not exists workspace_shares_workspace_idx
  on public.workspace_shares (workspace_id) where revoked_at is null;

alter table public.workspace_shares enable row level security;
-- Service role only: the prod /share/[token] route resolves the token and renders the scope.

comment on table public.workspace_shares is
  'Unlisted read-only client share links; token hashes only, revoked/expiry checked by the app.';
