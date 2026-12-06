-- Audit hardening: privilege boundaries, workspace delete cascades, RLS
-- performance, Rail search correctness and index hygiene.
--
-- Append-only: no historical migration or existing object definition is
-- replaced by a new table. Every statement below tightens an existing object.

-- ───────────────────────── extension schema ─────────────────────────────

create schema if not exists extensions;
grant usage on schema extensions to public, anon, authenticated, service_role;
alter extension pg_trgm set schema extensions;

-- ───────────────────────── public live views ────────────────────────────

alter view public.live_items set (security_invoker = true);
alter view public.live_source_status set (security_invoker = true);

revoke all on public.live_items from public, anon, authenticated;
revoke all on public.live_source_status from public, anon, authenticated;
grant select on public.live_items to service_role;
grant select on public.live_source_status to service_role;

-- ─────────────────────── helper and trigger functions ───────────────────

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.is_workspace_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace
      and user_id = (select auth.uid())
      and status = 'active'
  );
$$;

create or replace function public.is_workspace_owner(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspaces
    where id = p_workspace
      and owner_id = (select auth.uid())
      and deleted_at is null
  );
$$;

create or replace function public.has_workspace_permission(p_workspace uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    left join public.workspace_roles r on r.id = m.role_id
    where m.workspace_id = p_workspace
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (m.is_owner or p_permission = any (r.permissions))
  );
$$;

create or replace function public.is_admitted_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (p_user = (select auth.uid()) or (select auth.role()) = 'service_role')
    and exists (
      select 1 from public.account_invites
      where claimed_by = p_user and used_at is not null
    );
$$;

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
    and m.user_id = (select auth.uid())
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

revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.is_workspace_member(uuid) from public, anon;
revoke all on function public.is_workspace_owner(uuid) from public, anon;
revoke all on function public.has_workspace_permission(uuid, text) from public, anon;
revoke all on function public.is_admitted_account(uuid) from public, anon;
revoke all on function public.claim_workspace_invite(text, uuid, text) from public, anon, authenticated;
revoke all on function public.assert_owned_workspace_limit(uuid, uuid) from public, anon, authenticated;
revoke all on function public.assert_shared_workspace_limit(uuid, uuid) from public, anon, authenticated;
revoke all on function public.assert_workspace_members_limits(uuid) from public, anon, authenticated;
revoke all on function public.provision_workspace() from public, anon, authenticated;
revoke all on function public.workspaces_guard() from public, anon, authenticated;
revoke all on function public.workspace_members_guard() from public, anon, authenticated;
revoke all on function public.workspace_invites_guard() from public, anon, authenticated;
revoke all on function public.rail_items_outbox() from public, anon, authenticated;
revoke all on function public.rail_source_allowed(uuid, text) from public, anon, authenticated;

grant execute on function public.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function public.is_workspace_owner(uuid) to authenticated, service_role;
grant execute on function public.has_workspace_permission(uuid, text) to authenticated, service_role;
grant execute on function public.is_admitted_account(uuid) to authenticated, service_role;
grant execute on function public.claim_workspace_invite(text, uuid, text) to service_role;
grant execute on function public.rail_source_allowed(uuid, text) to authenticated;

-- ─────────────────── workspace member delete guard ──────────────────────

create or replace function public.workspace_members_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  workspace_owner uuid;
begin
  if tg_op = 'DELETE' then
    if old.is_owner and exists (select 1 from public.workspaces where id = old.workspace_id) then
      raise exception 'workspace_owner_cannot_be_removed' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.is_owner then
      raise exception 'workspace_owner_membership_is_immutable' using errcode = 'P0001';
    end if;
    if old.workspace_id <> new.workspace_id or old.user_id <> new.user_id then
      raise exception 'workspace_membership_identity_is_immutable' using errcode = 'P0001';
    end if;
    if new.is_owner then
      raise exception 'workspace_owner_transfer_not_allowed' using errcode = 'P0001';
    end if;
  end if;

  select owner_id into workspace_owner from public.workspaces where id = new.workspace_id;

  if new.is_owner then
    -- only provisioning creates the owner row, and it must match the workspace owner;
    -- the partial unique index prevents a second owner row.
    if workspace_owner <> new.user_id then
      raise exception 'workspace_owner_mismatch' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if workspace_owner = new.user_id then
    raise exception 'workspace_owner_cannot_be_shared_member' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.workspace_roles
    where id = new.role_id and workspace_id = new.workspace_id
  ) then
    raise exception 'workspace_role_does_not_belong_to_workspace' using errcode = 'P0001';
  end if;

  if new.status = 'active' then
    perform public.assert_shared_workspace_limit(new.user_id, new.workspace_id);
  end if;
  return new;
end $$;

revoke all on function public.workspace_members_guard() from public, anon, authenticated;

-- ───────────────────── workspace delete cascades ────────────────────────

alter table public.workspace_members
  drop constraint if exists workspace_members_role_id_fkey;
alter table public.workspace_members
  add constraint workspace_members_role_id_fkey
  foreign key (role_id) references public.workspace_roles (id) on delete no action;

alter table public.workspace_invites
  drop constraint if exists workspace_invites_role_id_fkey;
alter table public.workspace_invites
  add constraint workspace_invites_role_id_fkey
  foreign key (role_id) references public.workspace_roles (id) on delete no action;

alter table public.integration_settings
  drop constraint if exists integration_settings_workspace_id_fkey;
alter table public.integration_settings
  add constraint integration_settings_workspace_id_fkey
  foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.integration_setup_requests
  drop constraint if exists integration_setup_requests_workspace_id_fkey;
alter table public.integration_setup_requests
  add constraint integration_setup_requests_workspace_id_fkey
  foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.agent_devices
  drop constraint if exists agent_devices_workspace_id_fkey;
alter table public.agent_devices
  add constraint agent_devices_workspace_id_fkey
  foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.agent_pairings
  drop constraint if exists agent_pairings_workspace_id_fkey;
alter table public.agent_pairings
  add constraint agent_pairings_workspace_id_fkey
  foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.agent_access_tokens
  drop constraint if exists agent_access_tokens_device_id_fkey;
alter table public.agent_access_tokens
  add constraint agent_access_tokens_device_id_fkey
  foreign key (device_id) references public.agent_devices (id) on delete cascade;

-- ─────────────────────────── primary keys ───────────────────────────────

alter table public.collector_item_links
  drop constraint if exists collector_item_links_record_id_item_id_key;
alter table public.collector_item_links
  add constraint collector_item_links_pkey primary key (record_id, item_id);

alter table public.integration_settings
  alter column workspace_id set not null,
  alter column source_id set not null;
alter table public.integration_settings
  drop constraint if exists integration_settings_workspace_id_source_id_key;
alter table public.integration_settings
  add constraint integration_settings_pkey primary key (workspace_id, source_id);

-- ─────────────────── service-role-only table access ─────────────────────

revoke all on public.account_invites from public, anon, authenticated;
revoke all on public.ai_user_monthly_usage from public, anon, authenticated;
revoke all on public.integration_settings from public, anon, authenticated;
revoke all on public.integration_setup_requests from public, anon, authenticated;
revoke all on public.jobs from public, anon, authenticated;
revoke all on public.rail_index_outbox from public, anon, authenticated;
revoke all on public.worker_status from public, anon, authenticated;
revoke all on public.workspace_shares from public, anon, authenticated;

grant select, insert, update, delete on public.account_invites to service_role;
grant select, insert, update, delete on public.ai_user_monthly_usage to service_role;
grant select, insert, update, delete on public.integration_settings to service_role;
grant select, insert, update, delete on public.integration_setup_requests to service_role;
grant select, insert, update, delete on public.jobs to service_role;
grant select, insert, update, delete on public.rail_index_outbox to service_role;
grant select, insert, update, delete on public.worker_status to service_role;
grant select, insert, update, delete on public.workspace_shares to service_role;

revoke all on sequence public.jobs_id_seq from public, anon, authenticated;
revoke all on sequence public.rail_index_outbox_id_seq from public, anon, authenticated;
grant usage, select on sequence public.jobs_id_seq to service_role;
grant usage, select on sequence public.rail_index_outbox_id_seq to service_role;

-- ────────────────────────── workspace RLS ───────────────────────────────

drop policy if exists "workspace_roles_owner_write" on public.workspace_roles;
create policy "workspace_roles_owner_insert" on public.workspace_roles
  for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));
create policy "workspace_roles_owner_update" on public.workspace_roles
  for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy "workspace_roles_owner_delete" on public.workspace_roles
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

drop policy if exists "workspace_members_owner_write" on public.workspace_members;
create policy "workspace_members_owner_insert" on public.workspace_members
  for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));
create policy "workspace_members_owner_update" on public.workspace_members
  for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy "workspace_members_owner_delete" on public.workspace_members
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

drop policy if exists "items_ws_write" on public.items;
create policy "items_ws_insert" on public.items
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "items_ws_update" on public.items
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "items_ws_delete" on public.items
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'));

drop policy if exists "profiles_ws_write" on public.profiles;
create policy "profiles_ws_insert" on public.profiles
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "profiles_ws_update" on public.profiles
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "profiles_ws_delete" on public.profiles
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'));

drop policy if exists "keyword_stats_ws_write" on public.keyword_stats;
create policy "keyword_stats_ws_insert" on public.keyword_stats
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "keyword_stats_ws_update" on public.keyword_stats
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "keyword_stats_ws_delete" on public.keyword_stats
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'));

drop policy if exists "source_status_ws_write" on public.source_status;
create policy "source_status_ws_insert" on public.source_status
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "source_status_ws_update" on public.source_status
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "source_status_ws_delete" on public.source_status
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'));

drop policy if exists "collector_records_ws_write" on public.collector_records;
create policy "collector_records_ws_insert" on public.collector_records
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "collector_records_ws_update" on public.collector_records
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "collector_records_ws_delete" on public.collector_records
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'));

drop policy if exists "collector_item_links_ws_write" on public.collector_item_links;
create policy "collector_item_links_ws_insert" on public.collector_item_links
  for insert to authenticated
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "collector_item_links_ws_update" on public.collector_item_links
  for update to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));
create policy "collector_item_links_ws_delete" on public.collector_item_links
  for delete to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'));

drop policy if exists "collector_state_ws_read" on public.collector_state;

-- ───────────────────────────── rail RLS ─────────────────────────────────

drop policy if exists "rail_conversations_member_read" on public.rail_conversations;
create policy "rail_conversations_member_read" on public.rail_conversations
  for select to authenticated
  using (account_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

drop policy if exists "rail_messages_member_read" on public.rail_messages;
create policy "rail_messages_member_read" on public.rail_messages
  for select to authenticated
  using (account_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

drop policy if exists "rail_usage_read" on public.rail_usage_events;
create policy "rail_usage_read" on public.rail_usage_events
  for select to authenticated
  using (
    account_id = (select auth.uid())
    or public.rail_source_allowed(workspace_id, 'source_health')
  );

drop policy if exists rail_memory_read on public.rail_memory;
drop policy if exists rail_memory_write on public.rail_memory;
create policy rail_memory_read on public.rail_memory
  for select to authenticated
  using (
    account_id = (select auth.uid())
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );
create policy rail_memory_insert on public.rail_memory
  for insert to authenticated
  with check (
    account_id = (select auth.uid())
    and confirmed
    and expires_at > now()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );
create policy rail_memory_update on public.rail_memory
  for update to authenticated
  using (
    account_id = (select auth.uid())
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  )
  with check (
    account_id = (select auth.uid())
    and confirmed
    and expires_at > now()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );
create policy rail_memory_delete on public.rail_memory
  for delete to authenticated
  using (
    account_id = (select auth.uid())
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.rail_memory_enabled
    )
  );

drop policy if exists rail_docs_global_read on public.rail_knowledge_documents;
drop policy if exists rail_docs_workspace_read on public.rail_knowledge_documents;
create policy rail_docs_global_read on public.rail_knowledge_documents
  for select to anon
  using (workspace_id is null and approved and evidence_kind = 'product');
create policy rail_docs_authenticated_read on public.rail_knowledge_documents
  for select to authenticated
  using (
    (workspace_id is null and approved and evidence_kind = 'product')
    or (workspace_id is not null and public.rail_source_allowed(workspace_id, source_type))
  );

drop policy if exists rail_chunks_global_read on public.rail_knowledge_chunks;
drop policy if exists rail_chunks_workspace_read on public.rail_knowledge_chunks;
create policy rail_chunks_global_read on public.rail_knowledge_chunks
  for select to anon
  using (
    exists (
      select 1 from public.rail_knowledge_documents d
      where d.id = document_id
        and d.workspace_id is null
        and d.approved
        and d.evidence_kind = 'product'
    )
  );
create policy rail_chunks_authenticated_read on public.rail_knowledge_chunks
  for select to authenticated
  using (
    exists (
      select 1 from public.rail_knowledge_documents d
      where d.id = document_id
        and (
          (d.workspace_id is null and d.approved and d.evidence_kind = 'product')
          or (d.workspace_id is not null and public.rail_source_allowed(d.workspace_id, d.source_type))
        )
    )
  );

-- ─────────────────────────── rail RPCs ──────────────────────────────────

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
set search_path = public, extensions, pg_temp
as $$
  with q as (
    select
      btrim(p_query) as value,
      replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') as pattern
  )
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
      case when length(q.value) >= 3 then extensions.similarity(d.title, q.value) else 0 end,
      case when length(q.value) >= 3 then extensions.similarity(c.content, q.value) * 0.75 else 0 end,
      case when d.title ilike '%' || q.pattern || '%' escape '\' then 0.9 else 0 end,
      case when c.content ilike '%' || q.pattern || '%' escape '\' then 0.65 else 0 end,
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
      d.title ilike '%' || q.pattern || '%' escape '\'
      or c.content ilike '%' || q.pattern || '%' escape '\'
      or c.search_vector @@ plainto_tsquery('simple', q.value)
    )
  order by 11 desc, d.updated_at desc, c.id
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
set search_path = public, extensions, pg_temp
as $$
declare
  v_query text := btrim(p_query);
  v_pattern text;
begin
  if p_workspace is null or length(v_query) = 0 or length(v_query) > 500 then
    raise exception using errcode = '22023', message = 'invalid knowledge query';
  end if;
  v_pattern := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace
      and m.user_id = (select auth.uid())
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
      case when length(v_query) >= 3 then extensions.similarity(d.title, v_query) else 0 end,
      case when length(v_query) >= 3 then extensions.similarity(c.content, v_query) * 0.75 else 0 end,
      case when d.title ilike '%' || v_pattern || '%' escape '\' then 0.9 else 0 end,
      case when c.content ilike '%' || v_pattern || '%' escape '\' then 0.65 else 0 end,
      case when c.search_vector @@ plainto_tsquery('simple', v_query) then 0.45 else 0 end
    )::double precision
  from public.rail_knowledge_chunks c
  join public.rail_knowledge_documents d on d.id = c.document_id
  where d.workspace_id = p_workspace
    and d.evidence_kind = 'workspace'
    and public.rail_source_allowed(d.workspace_id, d.source_type)
    and (
      d.title ilike '%' || v_pattern || '%' escape '\'
      or c.content ilike '%' || v_pattern || '%' escape '\'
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
  order by 11 desc, d.updated_at desc, c.id
  limit least(greatest(p_limit, 1), 12);
end;
$$;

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
set search_path = public, extensions, pg_temp
as $$
declare
  v_query text := btrim(p_query);
  v_pattern text;
  v_operation text := lower(p_operation);
  v_field text := lower(p_field);
  v_value numeric;
  v_rows bigint;
  v_where text := $where$workspace_id = $1 and deleted_at is null and archived_at is null and (title ilike $2 escape '\' or body ilike $2 escape '\') and ($3 is null or source = $3) and ($4 is null or keyword = $4) and ($5 is null or published >= $5::timestamptz) and ($6 is null or published <= $6::timestamptz)$where$;
begin
  if p_workspace is null or length(v_query) = 0 or length(v_query) > 500 then
    raise exception using errcode = '22023', message = 'invalid aggregate query';
  end if;
  v_pattern := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');
  if v_operation not in ('count', 'sum', 'avg', 'min', 'max') or v_field not in ('views', 'score') then
    raise exception using errcode = '22023', message = 'invalid aggregate operation';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  ) or not public.rail_source_allowed(p_workspace, 'items') then
    raise exception using errcode = '42501', message = 'workspace permission required';
  end if;
  execute format('select count(*) from public.items where %s', v_where)
    into v_rows
    using p_workspace, '%' || v_pattern || '%',
      p_filters ->> 'source', p_filters ->> 'keyword',
      p_filters ->> 'from', p_filters ->> 'to';
  if v_operation = 'count' then
    v_value := v_rows;
  else
    execute format('select %s(coalesce(%I, 0)) from public.items where %s', v_operation, v_field, v_where)
      into v_value
      using p_workspace, '%' || v_pattern || '%',
        p_filters ->> 'source', p_filters ->> 'keyword',
        p_filters ->> 'from', p_filters ->> 'to';
  end if;
  return jsonb_build_object('value', coalesce(v_value, 0), 'rows', v_rows);
end;
$$;

revoke all on function public.rail_search_global_knowledge(text, integer) from public, anon, authenticated;
revoke all on function public.rail_search_workspace_knowledge(uuid, text, integer, jsonb) from public, anon, authenticated;
revoke all on function public.rail_aggregate_workspace_records(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.rail_search_global_knowledge(text, integer) to anon, authenticated;
grant execute on function public.rail_search_workspace_knowledge(uuid, text, integer, jsonb) to authenticated;
grant execute on function public.rail_aggregate_workspace_records(uuid, text, text, text, jsonb) to authenticated;

-- ──────────────────────────── FK indexes ────────────────────────────────

create index if not exists daily_monitor_runs_ws_stage_status_run_idx
  on public.daily_monitor_runs (workspace_id, stage, status, run_day desc);
create index if not exists account_invites_claimed_by_idx
  on public.account_invites (claimed_by);
create index if not exists collector_item_links_workspace_id_idx
  on public.collector_item_links (workspace_id);
create index if not exists market_candidate_decisions_competitor_id_idx
  on public.market_candidate_decisions (competitor_id);
create index if not exists workspace_members_role_id_idx
  on public.workspace_members (role_id);
create index if not exists workspace_invites_role_id_idx
  on public.workspace_invites (role_id);
create index if not exists analysis_revisions_analysis_id_idx
  on public.analysis_revisions (analysis_id);
create index if not exists workspace_todos_brief_id_idx
  on public.workspace_todos (brief_id);
create index if not exists jobs_device_id_idx
  on public.jobs (device_id);
create index if not exists workspaces_owner_id_idx
  on public.workspaces (owner_id);
create index if not exists workspace_invites_workspace_id_idx
  on public.workspace_invites (workspace_id);
create index if not exists workspace_shares_workspace_id_idx
  on public.workspace_shares (workspace_id);
create index if not exists workspace_members_user_id_idx
  on public.workspace_members (user_id);

create index if not exists items_ws_active_score_idx
  on public.items (workspace_id, score desc, id)
  where deleted_at is null and archived_at is null;

-- ───────────────────────── dead index cleanup ───────────────────────────

drop index if exists public.items_feed_idx;
drop index if exists public.items_source_idx;
drop index if exists public.items_published_idx;
drop index if exists public.items_archive_idx;
drop index if exists public.items_trash_idx;
drop index if exists public.items_keyword_key_idx;
drop index if exists public.collector_records_feed_idx;
drop index if exists public.collector_state_due_idx;
drop index if exists public.profiles_ws_idx;
drop index if exists public.source_status_ws_idx;
drop index if exists public.source_connections_ws_idx;
drop index if exists public.ai_outputs_ws_kind_idx;
drop index if exists public.agent_source_connections_device_idx;
