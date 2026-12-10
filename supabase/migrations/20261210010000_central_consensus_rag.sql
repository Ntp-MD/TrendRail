-- Phase 1.2: Consensus Engine, pgvector, and central_knowledge_chunks.
-- Promoted consensus facts (corroborated / high_consensus only) distilled from
-- `raw_signals` into the shared central knowledge pool with a 45-day TTL.
-- Evergreen chunks are exempt from pruning. Reads are public (anon +
-- authenticated SELECT under RLS); writes are service-role only, and expiry
-- pruning is a service-role-only security-definer RPC.

set search_path = public, extensions, pg_temp;

create extension if not exists vector;
create extension if not exists pg_trgm;

create table if not exists public.central_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  cluster_key text not null unique,
  title text not null,
  summary text not null,
  lane text not null check (lane in ('fast', 'media', 'global', 'authority', 'digest', 'crowd')),
  confidence_tier text not null check (confidence_tier in ('corroborated', 'high_consensus', 'evergreen')),
  source_count integer not null check (source_count >= 1),
  raw_signal_count integer not null check (raw_signal_count >= 1),
  pr_collapsed_count integer not null default 0,
  has_tier1_authority boolean not null default false,
  is_evergreen boolean not null default false,
  sources jsonb not null default '[]'::jsonb,
  evidence_ids uuid[] not null default '{}'::uuid[],
  embedding vector(768),
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, ''))
  ) stored,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);

create index if not exists central_chunks_embedding_hnsw_idx
  on public.central_knowledge_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists central_chunks_search_vector_idx
  on public.central_knowledge_chunks using gin (search_vector);
create index if not exists central_chunks_title_trgm_idx
  on public.central_knowledge_chunks using gin (title gin_trgm_ops);
create index if not exists central_chunks_tier_published_idx
  on public.central_knowledge_chunks (confidence_tier, published_at desc);
create index if not exists central_chunks_expires_at_idx
  on public.central_knowledge_chunks (expires_at);

alter table public.raw_signals
  add column if not exists cluster_key text,
  add column if not exists consensus_tier text,
  add column if not exists processed_at timestamptz;

alter table public.central_knowledge_chunks enable row level security;

drop policy if exists "central_chunks_public_read" on public.central_knowledge_chunks;
create policy "central_chunks_public_read"
  on public.central_knowledge_chunks
  for select to anon, authenticated
  using (true);

grant select on public.central_knowledge_chunks to anon, authenticated;

create or replace function public.prune_expired_central_chunks()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer;
begin
  delete from public.central_knowledge_chunks
  where not is_evergreen and expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_expired_central_chunks() from public, anon, authenticated;
grant execute on function public.prune_expired_central_chunks() to service_role;
