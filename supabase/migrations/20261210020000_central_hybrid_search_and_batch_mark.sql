-- Phase 1.2 fix + Phase 1.3: batch-mark RPC and hybrid search with time-decay.
-- `mark_raw_signals_processed` replaces the pipeline's per-group UPDATE loop with
-- a single batch UPDATE (service-role only). `search_central_knowledge` blends
-- pgvector cosine distance with pg_trgm / ILIKE / full-text lexical signals
-- (0.6 / 0.4) and multiplies by an exponential freshness weight (14-day
-- half-life by default), exempting evergreen chunks from decay. Public reads
-- are intended for the free no-login search surface, matching the existing
-- public-read RLS policy on `central_knowledge_chunks`.
-- `search_central_knowledge` includes the `extensions` schema in its
-- search_path (it previously used set search_path = public, pg_temp alone,
-- which cannot resolve pg_trgm `similarity()` on Supabase, where pg_trgm
-- is installed into `extensions`).

create or replace function public.mark_raw_signals_processed(p_updates jsonb)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with updated as (
    update public.raw_signals as r
    set
      cluster_key = u.cluster_key,
      consensus_tier = u.consensus_tier,
      processed_at = u.processed_at
    from jsonb_to_recordset(p_updates) as u(id uuid, cluster_key text, consensus_tier text, processed_at timestamptz)
    where r.id = u.id
    returning r.id
  )
  select count(*)::integer from updated;
$$;

revoke all on function public.mark_raw_signals_processed(jsonb) from public, anon, authenticated;
grant execute on function public.mark_raw_signals_processed(jsonb) to service_role;

create or replace function public.search_central_knowledge(
  p_query text,
  p_embedding vector(768),
  p_limit integer default 8,
  p_half_life_days double precision default 14.0
)
returns table (
  id uuid,
  cluster_key text,
  title text,
  summary text,
  lane text,
  confidence_tier text,
  source_count integer,
  has_tier1_authority boolean,
  is_evergreen boolean,
  sources jsonb,
  published_at timestamptz,
  semantic_score double precision,
  freshness_weight double precision,
  final_score double precision
)
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  with scored as (
    select
      c.id,
      c.cluster_key,
      c.title,
      c.summary,
      c.lane,
      c.confidence_tier,
      c.source_count,
      c.has_tier1_authority,
      c.is_evergreen,
      c.sources,
      c.published_at,
      case
        when c.embedding is null or p_embedding is null then 0.0
        else greatest(0.0, 1.0 - (c.embedding <=> p_embedding))
      end as vector_score,
      (
        coalesce(similarity(c.title, p_query), 0.0)
        + case
          when c.title ilike '%' || p_query || '%'
            or c.summary ilike '%' || p_query || '%'
          then 1.0 else 0.0
        end
        + case
          when c.search_vector @@ plainto_tsquery('simple', p_query)
          then 1.0 else 0.0
        end
      ) / 3.0 as lexical_score,
      case
        when c.is_evergreen then 1.0
        else exp(-ln(2.0) * greatest(0.0, extract(epoch from (now() - c.published_at)) / 86400.0) / greatest(p_half_life_days, 1.0))
      end as freshness_weight
    from public.central_knowledge_chunks as c
    where c.is_evergreen or c.expires_at is null or c.expires_at > now()
  ),
  ranked as (
    select
      scored.id,
      scored.cluster_key,
      scored.title,
      scored.summary,
      scored.lane,
      scored.confidence_tier,
      scored.source_count,
      scored.has_tier1_authority,
      scored.is_evergreen,
      scored.sources,
      scored.published_at,
      scored.freshness_weight,
      0.6 * vector_score + 0.4 * lexical_score as semantic_score,
      (0.6 * vector_score + 0.4 * lexical_score) * scored.freshness_weight as final_score
    from scored
  )
  select
    ranked.id,
    ranked.cluster_key,
    ranked.title,
    ranked.summary,
    ranked.lane,
    ranked.confidence_tier,
    ranked.source_count,
    ranked.has_tier1_authority,
    ranked.is_evergreen,
    ranked.sources,
    ranked.published_at,
    ranked.semantic_score,
    ranked.freshness_weight,
    ranked.final_score
  from ranked
  where semantic_score > 0.05
  order by final_score desc, published_at desc
  limit greatest(coalesce(p_limit, 8), 1);
$$;

revoke all on function public.search_central_knowledge(text, vector(768), integer, double precision) from public;
grant execute on function public.search_central_knowledge(text, vector(768), integer, double precision) to anon, authenticated, service_role;
