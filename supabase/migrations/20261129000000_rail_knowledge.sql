create extension if not exists pg_trgm;

alter table public.workspaces
  add column if not exists rail_memory_enabled boolean not null default false;

create table if not exists public.rail_knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  evidence_kind text not null check (evidence_kind in ('product', 'workspace', 'web')),
  source_type text not null check (source_type in ('product', 'items', 'profile', 'competitors', 'plan', 'jobs', 'source_health', 'analyses', 'web')),
  source_key text not null,
  title text not null default '',
  url text,
  content text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  approved boolean not null default false,
  content_hash text not null,
  indexer_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);

create unique index if not exists rail_docs_global_key_idx
  on public.rail_knowledge_documents(source_key, indexer_version)
  where workspace_id is null;
create unique index if not exists rail_docs_workspace_key_idx
  on public.rail_knowledge_documents(workspace_id, source_key, indexer_version)
  where workspace_id is not null;
create index if not exists rail_docs_workspace_idx
  on public.rail_knowledge_documents(workspace_id, source_type, updated_at desc);
create index if not exists rail_docs_title_trgm_idx
  on public.rail_knowledge_documents using gin (title gin_trgm_ops);

create table if not exists public.rail_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.rail_knowledge_documents(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 0),
  title text not null default '',
  content text not null,
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || content)
  ) stored,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists rail_chunks_workspace_idx
  on public.rail_knowledge_chunks(workspace_id, document_id, chunk_index);
create index if not exists rail_chunks_content_trgm_idx
  on public.rail_knowledge_chunks using gin (content gin_trgm_ops);
create index if not exists rail_chunks_title_trgm_idx
  on public.rail_knowledge_chunks using gin (title gin_trgm_ops);
create index if not exists rail_chunks_search_idx
  on public.rail_knowledge_chunks using gin (search_vector);

create table if not exists public.rail_memory (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('summary', 'preference')),
  content text not null check (length(btrim(content)) between 1 and 4000),
  confirmed boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rail_memory_scope_idx
  on public.rail_memory(workspace_id, account_id, expires_at desc);

create table if not exists public.rail_index_outbox (
  id bigserial primary key,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  event_type text not null check (event_type in ('insert', 'update', 'delete')),
  source_type text not null,
  source_id text not null,
  payload jsonb not null default '{}'::jsonb,
  indexer_version integer not null default 1,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists rail_outbox_pending_idx
  on public.rail_index_outbox(status, available_at, id);
create index if not exists rail_outbox_source_idx
  on public.rail_index_outbox(workspace_id, source_type, source_id, indexer_version);

create table if not exists public.rail_usage_events (
  id bigserial primary key,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  account_id uuid references auth.users(id) on delete set null,
  operation text not null check (operation in ('retrieval', 'web', 'model', 'verifier')),
  units numeric not null check (units >= 0),
  latency_ms integer not null check (latency_ms >= 0),
  cache_hit boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists rail_usage_scope_idx
  on public.rail_usage_events(workspace_id, account_id, created_at desc);

create or replace function public.rail_source_allowed(p_workspace uuid, p_source text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner boolean;
  v_role text;
  v_permissions text[];
begin
  if p_workspace is null then
    return false;
  end if;
  select m.is_owner, r.name, r.permissions
    into v_owner, v_role, v_permissions
  from public.workspace_members m
  left join public.workspace_roles r on r.id = m.role_id
  where m.workspace_id = p_workspace
    and m.user_id = auth.uid()
    and m.status = 'active';
  if not found then
    return false;
  end if;
  if v_owner then
    return true;
  end if;
  if v_role = 'admin' then
    return true;
  end if;
  if v_role = 'viewer' then
    return false;
  end if;
  if p_source in ('items', 'profile', 'competitors', 'plan') then
    return 'items.view' = any(coalesce(v_permissions, array[]::text[]));
  end if;
  return false;
end;
$$;

revoke all on function public.rail_source_allowed(uuid, text) from public, anon, authenticated;
grant execute on function public.rail_source_allowed(uuid, text) to authenticated;

alter table public.rail_knowledge_documents enable row level security;
alter table public.rail_knowledge_chunks enable row level security;
alter table public.rail_memory enable row level security;
alter table public.rail_index_outbox enable row level security;
alter table public.rail_usage_events enable row level security;

create policy rail_docs_global_read on public.rail_knowledge_documents
  for select to anon, authenticated
  using (workspace_id is null and approved and evidence_kind = 'product');
create policy rail_docs_workspace_read on public.rail_knowledge_documents
  for select to authenticated
  using (workspace_id is not null and public.rail_source_allowed(workspace_id, source_type));
create policy rail_chunks_global_read on public.rail_knowledge_chunks
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.rail_knowledge_documents d
      where d.id = document_id
        and d.workspace_id is null
        and d.approved
        and d.evidence_kind = 'product'
    )
  );
create policy rail_chunks_workspace_read on public.rail_knowledge_chunks
  for select to authenticated
  using (
    exists (
      select 1 from public.rail_knowledge_documents d
      where d.id = document_id
        and d.workspace_id is not null
        and public.rail_source_allowed(d.workspace_id, d.source_type)
    )
  );
create policy rail_memory_read on public.rail_memory
  for select to authenticated
  using (
    account_id = auth.uid()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );
create policy rail_memory_write on public.rail_memory
  for all to authenticated
  using (
    account_id = auth.uid()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  )
  with check (
    account_id = auth.uid()
    and confirmed
    and expires_at > now()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );
create policy rail_usage_read on public.rail_usage_events
  for select to authenticated
  using (
    account_id = auth.uid()
    or public.rail_source_allowed(workspace_id, 'source_health')
  );

create or replace function public.rail_search_global_knowledge(p_query text, p_limit integer)
returns table (
  evidence_id text,
  source_type text,
  source_id text,
  title text,
  url text,
  content text,
  published_at timestamptz,
  checked_at timestamptz,
  workspace_id uuid,
  metadata jsonb,
  lexical_score double precision
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with q as (select btrim(p_query) as value)
  select
    'K:' || d.source_key,
    d.evidence_kind,
    d.source_key,
    d.title,
    d.url,
    c.content,
    nullif(d.metadata ->> 'publishedAt', '')::timestamptz,
    d.updated_at,
    null::uuid,
    d.metadata,
    greatest(
      case when length(q.value) >= 3 then similarity(d.title, q.value) else 0 end,
      case when length(q.value) >= 3 then similarity(c.content, q.value) * 0.75 else 0 end,
      case when d.title ilike '%' || q.value || '%' then 0.9 else 0 end,
      case when c.content ilike '%' || q.value || '%' then 0.65 else 0 end,
      case when c.search_vector @@ plainto_tsquery('simple', q.value) then 0.45 else 0 end
    )::double precision
  from public.rail_knowledge_chunks c
  join public.rail_knowledge_documents d on d.id = c.document_id
  cross join q
  where d.workspace_id is null
    and d.approved
    and d.evidence_kind = 'product'
    and length(q.value) between 1 and 500
    and (
      d.title ilike '%' || q.value || '%'
      or c.content ilike '%' || q.value || '%'
      or c.search_vector @@ plainto_tsquery('simple', q.value)
    )
  order by lexical_score desc, d.updated_at desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

create or replace function public.rail_search_workspace_knowledge(
  p_workspace uuid,
  p_query text,
  p_limit integer,
  p_filters jsonb default '{}'::jsonb
)
returns table (
  evidence_id text,
  source_type text,
  source_id text,
  title text,
  url text,
  content text,
  published_at timestamptz,
  checked_at timestamptz,
  workspace_id uuid,
  metadata jsonb,
  lexical_score double precision
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_query text := btrim(p_query);
begin
  if p_workspace is null or length(v_query) = 0 or length(v_query) > 500 then
    raise exception using errcode = '22023', message = 'invalid knowledge query';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace
      and m.user_id = auth.uid()
      and m.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'workspace membership required';
  end if;
  return query
  select
    'W:' || d.source_key,
    d.evidence_kind,
    d.source_key,
    d.title,
    d.url,
    c.content,
    nullif(d.metadata ->> 'publishedAt', '')::timestamptz,
    d.updated_at,
    d.workspace_id,
    d.metadata,
    greatest(
      case when length(v_query) >= 3 then similarity(d.title, v_query) else 0 end,
      case when length(v_query) >= 3 then similarity(c.content, v_query) * 0.75 else 0 end,
      case when d.title ilike '%' || v_query || '%' then 0.9 else 0 end,
      case when c.content ilike '%' || v_query || '%' then 0.65 else 0 end,
      case when c.search_vector @@ plainto_tsquery('simple', v_query) then 0.45 else 0 end
    )::double precision
  from public.rail_knowledge_chunks c
  join public.rail_knowledge_documents d on d.id = c.document_id
  where d.workspace_id = p_workspace
    and d.evidence_kind = 'workspace'
    and public.rail_source_allowed(d.workspace_id, d.source_type)
    and (
      d.title ilike '%' || v_query || '%'
      or c.content ilike '%' || v_query || '%'
      or c.search_vector @@ plainto_tsquery('simple', v_query)
    )
    and (
      p_filters ->> 'source' is null
      or d.metadata ->> 'source' = p_filters ->> 'source'
    )
    and (
      p_filters ->> 'keyword' is null
      or d.metadata ->> 'keyword' = p_filters ->> 'keyword'
    )
    and (
      p_filters ->> 'from' is null
      or coalesce((d.metadata ->> 'publishedAt')::timestamptz, d.created_at) >= (p_filters ->> 'from')::timestamptz
    )
    and (
      p_filters ->> 'to' is null
      or coalesce((d.metadata ->> 'publishedAt')::timestamptz, d.created_at) <= (p_filters ->> 'to')::timestamptz
    )
  order by lexical_score desc, d.updated_at desc, c.id
  limit least(greatest(p_limit, 1), 12);
end;
$$;

revoke all on function public.rail_search_global_knowledge(text, integer) from public, anon, authenticated;
revoke all on function public.rail_search_workspace_knowledge(uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.rail_search_global_knowledge(text, integer) to anon, authenticated;
grant execute on function public.rail_search_workspace_knowledge(uuid, text, integer, jsonb) to authenticated;

create or replace function public.rail_items_outbox()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_workspace uuid;
  v_event text;
begin
  if tg_op = 'DELETE' then
    v_id := old.id::text;
    v_workspace := old.workspace_id;
    v_event := 'delete';
  else
    v_id := new.id::text;
    v_workspace := new.workspace_id;
    v_event := case when tg_op = 'INSERT' then 'insert' else 'update' end;
  end if;
  insert into public.rail_index_outbox(workspace_id, event_type, source_type, source_id)
  values (v_workspace, v_event, 'items', v_id);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists rail_items_outbox_trigger on public.items;
create trigger rail_items_outbox_trigger
  after insert or update or delete on public.items
  for each row execute function public.rail_items_outbox();

create or replace function public.rail_aggregate_workspace_records(
  p_workspace uuid,
  p_query text,
  p_operation text,
  p_field text,
  p_filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_query text := btrim(p_query);
  v_operation text := lower(p_operation);
  v_field text := lower(p_field);
  v_value numeric;
  v_rows bigint;
  v_where text := 'workspace_id = $1 and deleted_at is null and archived_at is null and (title ilike $2 or body ilike $2) and ($3 is null or source = $3) and ($4 is null or keyword = $4) and ($5 is null or published >= $5) and ($6 is null or published <= $6)';
begin
  if p_workspace is null or length(v_query) = 0 or length(v_query) > 500 then
    raise exception using errcode = '22023', message = 'invalid aggregate query';
  end if;
  if v_operation not in ('count', 'sum', 'avg', 'min', 'max') or v_field not in ('views', 'score') then
    raise exception using errcode = '22023', message = 'invalid aggregate operation';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = auth.uid() and m.status = 'active'
  ) or not public.rail_source_allowed(p_workspace, 'items') then
    raise exception using errcode = '42501', message = 'workspace permission required';
  end if;
  execute format('select count(*) from public.items where %s', v_where)
    into v_rows
    using p_workspace, '%' || v_query || '%',
      p_filters ->> 'source', p_filters ->> 'keyword',
      p_filters ->> 'from', p_filters ->> 'to';
  if v_operation = 'count' then
    v_value := v_rows;
  else
    execute format('select %s(coalesce(%I, 0)) from public.items where %s', v_operation, v_field, v_where)
      into v_value
      using p_workspace, '%' || v_query || '%',
        p_filters ->> 'source', p_filters ->> 'keyword',
        p_filters ->> 'from', p_filters ->> 'to';
  end if;
  return jsonb_build_object('value', coalesce(v_value, 0), 'rows', v_rows);
end;
$$;

revoke all on function public.rail_aggregate_workspace_records(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.rail_aggregate_workspace_records(uuid, text, text, text, jsonb) to authenticated;

create or replace function public.workspace_usage(p_workspace uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  ws_total bigint := 0;
  db_total bigint := 0;
  t text;
  tbl_size bigint;
  ws_rows bigint;
  all_rows bigint;
begin
  if p_workspace is null then
    raise exception 'workspace context missing';
  end if;
  for t in
    select unnest(array[
      'public.items',
      'public.profiles',
      'public.keyword_stats',
      'public.source_status',
      'public.collector_records',
      'public.collector_item_links',
      'public.collector_state',
      'public.jobs',
      'public.ai_outputs',
      'public.competitors',
      'public.analyses',
      'public.analysis_revisions',
      'public.rail_knowledge_documents',
      'public.rail_knowledge_chunks',
      'public.rail_memory',
      'public.rail_index_outbox',
      'public.rail_usage_events'
    ])
  loop
    execute format('select pg_total_relation_size(%L)', t) into tbl_size;
    db_total := db_total + coalesce(tbl_size, 0);
    execute format('select count(*) from %s', t) into all_rows;
    if coalesce(all_rows, 0) > 0 then
      execute format('select count(*) from %s where workspace_id = $1', t)
        using p_workspace into ws_rows;
      ws_total := ws_total + (coalesce(tbl_size, 0) * coalesce(ws_rows, 0) / all_rows)::bigint;
    end if;
  end loop;
  return jsonb_build_object('bytes', ws_total, 'total', db_total);
end;
$$;

revoke all on function public.workspace_usage(uuid) from public, anon, authenticated;
grant execute on function public.workspace_usage(uuid) to service_role;
