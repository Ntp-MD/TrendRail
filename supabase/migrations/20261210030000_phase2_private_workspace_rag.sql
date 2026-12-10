-- Phase 2.1: Private Workspace RAG.
-- Workspace-owned knowledge chunks (uploaded PDF/DOCX/CSV, competitor URLs,
-- web URLs, and notes) with pgvector embeddings. Access is strictly scoped:
-- RLS only admits active `workspace_members` of the row's own workspace (the
-- service role bypasses RLS by design and the API layer verifies membership
-- before every call), and `search_workspace_knowledge` filters
-- `c.workspace_id = p_workspace_id` in SQL on top of a membership check, so a
-- caller can never read another workspace's chunks (zero cross-workspace
-- leakage). Hybrid score mirrors central search: 0.6 vector cosine +
-- 0.4 lexical (pg_trgm / ILIKE / full-text).

set search_path = public, extensions, pg_temp;

create extension if not exists vector;
create extension if not exists pg_trgm;

create table if not exists public.workspace_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_type text not null check (source_type in ('pdf', 'docx', 'csv', 'url', 'competitor_url', 'note')),
  source_name text not null,
  source_url text,
  chunk_index integer not null default 0,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding vector(768),
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(source_name, '') || ' ' || coalesce(content, ''))
  ) stored,
  created_at timestamptz not null default now()
);

create index if not exists workspace_knowledge_workspace_idx
  on public.workspace_knowledge_chunks (workspace_id, created_at desc);
create index if not exists workspace_knowledge_embedding_hnsw_idx
  on public.workspace_knowledge_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists workspace_knowledge_search_vector_idx
  on public.workspace_knowledge_chunks using gin (search_vector);
create index if not exists workspace_knowledge_content_trgm_idx
  on public.workspace_knowledge_chunks using gin (content gin_trgm_ops);

alter table public.workspace_knowledge_chunks enable row level security;

drop policy if exists "workspace_knowledge_read_members" on public.workspace_knowledge_chunks;
create policy "workspace_knowledge_read_members"
  on public.workspace_knowledge_chunks
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists "workspace_knowledge_insert_members" on public.workspace_knowledge_chunks;
create policy "workspace_knowledge_insert_members"
  on public.workspace_knowledge_chunks
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "workspace_knowledge_update_members" on public.workspace_knowledge_chunks;
create policy "workspace_knowledge_update_members"
  on public.workspace_knowledge_chunks
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "workspace_knowledge_delete_members" on public.workspace_knowledge_chunks;
create policy "workspace_knowledge_delete_members"
  on public.workspace_knowledge_chunks
  for delete to authenticated
  using (public.is_workspace_member(workspace_id));

-- No anon access at all; authenticated members are bounded by the RLS
-- policies above, and service_role (backend ingestion/search) bypasses RLS.
revoke all on table public.workspace_knowledge_chunks from public, anon;
grant select, insert, update, delete on public.workspace_knowledge_chunks to authenticated;
grant all on public.workspace_knowledge_chunks to service_role;

create or replace function public.search_workspace_knowledge(
  p_workspace_id uuid,
  p_query text,
  p_embedding vector(768),
  p_limit integer default 6
)
returns table (
  id uuid,
  workspace_id uuid,
  source_type text,
  source_name text,
  source_url text,
  chunk_index integer,
  content text,
  metadata jsonb,
  created_at timestamptz,
  semantic_score double precision,
  vector_score double precision,
  lexical_score double precision,
  score double precision
)
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  with scored as (
    select
      c.id,
      c.workspace_id,
      c.source_type,
      c.source_name,
      c.source_url,
      c.chunk_index,
      c.content,
      c.metadata,
      c.created_at,
      case
        when c.embedding is null or p_embedding is null then 0.0
        else greatest(0.0, 1.0 - (c.embedding <=> p_embedding))
      end as vector_score,
      (
        greatest(
          coalesce(similarity(c.content, p_query), 0.0),
          coalesce(similarity(c.source_name, p_query), 0.0)
        )
        + case
          when c.content ilike '%' || p_query || '%'
            or c.source_name ilike '%' || p_query || '%'
          then 1.0 else 0.0
        end
        + case
          when c.search_vector @@ plainto_tsquery('simple', p_query)
          then 1.0 else 0.0
        end
      ) / 3.0 as lexical_score
    from public.workspace_knowledge_chunks as c
    where c.workspace_id = p_workspace_id
      and (
        auth.role() = 'service_role'
        or public.is_workspace_member(p_workspace_id)
      )
  ),
  ranked as (
    select
      scored.*,
      0.6 * scored.vector_score + 0.4 * scored.lexical_score as semantic_score
    from scored
  )
  select
    ranked.id,
    ranked.workspace_id,
    ranked.source_type,
    ranked.source_name,
    ranked.source_url,
    ranked.chunk_index,
    ranked.content,
    ranked.metadata,
    ranked.created_at,
    ranked.semantic_score,
    ranked.vector_score,
    ranked.lexical_score,
    ranked.semantic_score as score
  from ranked
  where ranked.semantic_score > 0.05
  order by ranked.semantic_score desc, ranked.created_at desc
  limit least(greatest(coalesce(p_limit, 6), 1), 50);
$$;

revoke all on function public.search_workspace_knowledge(uuid, text, vector(768), integer) from public, anon;
grant execute on function public.search_workspace_knowledge(uuid, text, vector(768), integer) to authenticated, service_role;
