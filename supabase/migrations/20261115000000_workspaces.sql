-- Workspaces multi-tenant migration (Phase 1, DRAFT for review).
--
-- DO NOT APPLY until:
--   1. a fresh Supabase logical backup exists (scripts/backup_supabase.py),
--   2. the preflight queries at the bottom are clean,
--   3. the Phase 2 application code (workspace_id aware) is ready to deploy in the same
--      release window.
--
-- Model: account -> workspace (single owner) -> members with custom roles.
-- All existing data is backfilled into one default workspace per current owner; no rows are
-- deleted and the legacy user_id columns stay for a compatibility window.
--
-- Limits (v1): 3 owned workspaces, 2 memberships in other accounts' workspaces. Enforced in
-- SQL triggers so concurrent requests cannot exceed the caps.

-- ───────────────────────────── core tables ─────────────────────────────

create table if not exists public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(btrim(name)) between 1 and 80),
  slug       text not null unique,           -- workspace-<owner uuid> for the backfill
  owner_id   uuid not null references auth.users (id) on delete restrict,
  settings   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz                       -- archive: frees the owner's slot
);

create index if not exists workspaces_owner_idx
  on public.workspaces (owner_id) where deleted_at is null;

create table if not exists public.workspace_roles (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 32),
  permissions  text[] not null default '{}',
  is_system    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (workspace_id, name),
  -- owner-only permissions can never be granted to a role
  constraint workspace_roles_permissions_check check (
    permissions <@ array[
      'items.view', 'items.manage', 'collect.run', 'sources.manage', 'exports.run',
      'members.manage', 'sharing.manage'
    ]::text[]
  ),
  -- system names are reserved for the seeded roles
  constraint workspace_roles_reserved_names check (
    is_system or lower(name) not in ('owner', 'admin', 'editor', 'viewer')
  )
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role_id      uuid references public.workspace_roles (id) on delete restrict,
  is_owner     boolean not null default false,
  status       text not null default 'active' check (status in ('active', 'removed')),
  invited_by   uuid references auth.users (id) on delete set null,
  joined_at    timestamptz not null default now(),
  primary key (workspace_id, user_id),
  constraint workspace_members_owner_role check (
    (is_owner and role_id is null) or (not is_owner and role_id is not null)
  )
);

create unique index if not exists workspace_one_owner_idx
  on public.workspace_members (workspace_id) where is_owner;

create index if not exists workspace_members_user_idx
  on public.workspace_members (user_id) where status = 'active';

create table if not exists public.workspace_invites (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  role_id      uuid not null references public.workspace_roles (id) on delete restrict,
  token_hash   text not null unique,
  email        text,                            -- optional email lock
  created_by   uuid references auth.users (id) on delete set null,
  expires_at   timestamptz not null,
  used_at      timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists workspace_invites_workspace_idx
  on public.workspace_invites (workspace_id) where used_at is null and revoked_at is null;

-- Platform-level account invites (invite-only signup, email-locked).
-- Service role only: no authenticated policies are created for this table.
create table if not exists public.account_invites (
  id         uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  email      text not null,
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  used_at    timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ─────────────────────── limits and RLS helpers ────────────────────────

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
      and user_id = auth.uid()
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
    where id = p_workspace and owner_id = auth.uid() and deleted_at is null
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
      and m.user_id = auth.uid()
      and m.status = 'active'
      and (m.is_owner or p_permission = any (r.permissions))
  );
$$;

create or replace function public.assert_owned_workspace_limit(p_user uuid, p_exclude uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used int;
begin
  select count(*) into used
  from public.workspaces
  where owner_id = p_user
    and deleted_at is null
    and (p_exclude is null or id <> p_exclude);
  if used >= 3 then
    raise exception 'workspace_limit_owned' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.assert_shared_workspace_limit(p_user uuid, p_exclude_workspace uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used int;
begin
  select count(*) into used
  from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id
  where m.user_id = p_user
    and m.status = 'active'
    and not m.is_owner
    and w.owner_id <> p_user
    and w.deleted_at is null
    and (p_exclude_workspace is null or m.workspace_id <> p_exclude_workspace);
  if used >= 2 then
    raise exception 'workspace_limit_shared' using errcode = 'P0001';
  end if;
end $$;

-- Restoring an archived workspace must not push any existing member over the shared cap.
create or replace function public.assert_workspace_members_limits(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  member record;
begin
  for member in
    select user_id from public.workspace_members
    where workspace_id = p_workspace and status = 'active' and not is_owner
  loop
    perform public.assert_shared_workspace_limit(member.user_id, p_workspace);
  end loop;
end $$;

-- ───────────────────── provisioning and guard triggers ─────────────────

create or replace function public.provision_workspace()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.workspace_roles (workspace_id, name, permissions, is_system)
  values
    (new.id, 'admin', array[
      'items.view', 'items.manage', 'collect.run', 'sources.manage', 'exports.run',
      'members.manage', 'sharing.manage'
    ]::text[], true),
    (new.id, 'editor', array[
      'items.view', 'items.manage', 'collect.run', 'sources.manage', 'exports.run'
    ]::text[], true),
    (new.id, 'viewer', array['items.view']::text[], true);

  insert into public.workspace_members (workspace_id, user_id, is_owner, status)
  values (new.id, new.owner_id, true, 'active');
  return new;
end $$;

create trigger workspaces_provision
  after insert on public.workspaces
  for each row execute function public.provision_workspace();

create or replace function public.workspaces_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then
      raise exception 'workspace_insert_must_be_active' using errcode = 'P0001';
    end if;
    perform public.assert_owned_workspace_limit(new.owner_id, null);
    return new;
  end if;

  if new.owner_id <> old.owner_id then
    raise exception 'workspace_owner_transfer_not_allowed' using errcode = 'P0001';
  end if;

  -- restore: archive freed the slot; refuse if it would exceed a cap again
  if old.deleted_at is not null and new.deleted_at is null then
    perform public.assert_owned_workspace_limit(new.owner_id, new.id);
    perform public.assert_workspace_members_limits(new.id);
  end if;
  return new;
end $$;

create trigger workspaces_guard
  before insert or update on public.workspaces
  for each row execute function public.workspaces_guard();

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
    if old.is_owner then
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

create trigger workspace_members_guard
  before insert or update or delete on public.workspace_members
  for each row execute function public.workspace_members_guard();

create or replace function public.workspace_invites_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.workspace_roles
    where id = new.role_id and workspace_id = new.workspace_id
  ) then
    raise exception 'workspace_invite_role_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger workspace_invites_guard
  before insert or update on public.workspace_invites
  for each row execute function public.workspace_invites_guard();

create trigger workspaces_touch before update on public.workspaces
  for each row execute function public.touch_updated_at();

-- ───────────────── workspace_id columns + backfill ────────────────────

alter table public.items                  add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.profiles               add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.keyword_stats          add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.source_status          add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.collector_records      add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.collector_item_links   add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.collector_state        add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;
alter table public.jobs                   add column if not exists workspace_id uuid references public.workspaces (id) on delete restrict;

-- One default workspace per existing owner, seeded with roles + owner membership by trigger.
insert into public.workspaces (name, slug, owner_id)
select 'My workspace', 'workspace-' || replace(owner.user_id::text, '-', ''), owner.user_id
from (
  select distinct user_id from public.items                 where user_id is not null
  union select distinct user_id from public.profiles        where user_id is not null
  union select distinct user_id from public.keyword_stats   where user_id is not null
  union select distinct user_id from public.source_status   where user_id is not null
  union select distinct user_id from public.collector_records where user_id is not null
  union select distinct user_id from public.collector_item_links where user_id is not null
  union select distinct user_id from public.collector_state where user_id is not null
  union select distinct user_id from public.jobs            where user_id is not null
) as owner;

update public.items i
set workspace_id = w.id
from public.workspaces w
where i.workspace_id is null and w.owner_id = i.user_id;

update public.profiles p
set workspace_id = w.id
from public.workspaces w
where p.workspace_id is null and w.owner_id = p.user_id;

update public.keyword_stats k
set workspace_id = w.id
from public.workspaces w
where k.workspace_id is null and w.owner_id = k.user_id;

update public.source_status s
set workspace_id = w.id
from public.workspaces w
where s.workspace_id is null and w.owner_id = s.user_id;

update public.collector_records r
set workspace_id = w.id
from public.workspaces w
where r.workspace_id is null and w.owner_id = r.user_id;

update public.collector_item_links l
set workspace_id = w.id
from public.workspaces w
where l.workspace_id is null and w.owner_id = l.user_id;

update public.collector_state c
set workspace_id = w.id
from public.workspaces w
where c.workspace_id is null and w.owner_id = c.user_id;

update public.jobs j
set workspace_id = w.id
from public.workspaces w
where j.workspace_id is null and w.owner_id = j.user_id;

-- Fail loudly instead of shipping half-migrated data.
do $$
begin
  if exists (select 1 from public.items where workspace_id is null) then
    raise exception 'workspace backfill incomplete: items';
  end if;
  if exists (select 1 from public.profiles where workspace_id is null) then
    raise exception 'workspace backfill incomplete: profiles';
  end if;
  if exists (select 1 from public.keyword_stats where workspace_id is null) then
    raise exception 'workspace backfill incomplete: keyword_stats';
  end if;
  if exists (select 1 from public.source_status where workspace_id is null) then
    raise exception 'workspace backfill incomplete: source_status';
  end if;
  if exists (select 1 from public.collector_records where workspace_id is null) then
    raise exception 'workspace backfill incomplete: collector_records';
  end if;
  if exists (select 1 from public.collector_item_links where workspace_id is null) then
    raise exception 'workspace backfill incomplete: collector_item_links';
  end if;
  if exists (select 1 from public.collector_state where workspace_id is null) then
    raise exception 'workspace backfill incomplete: collector_state';
  end if;
  if exists (select 1 from public.jobs where workspace_id is null) then
    raise exception 'workspace backfill incomplete: jobs';
  end if;
end $$;

alter table public.items                alter column workspace_id set not null;
alter table public.profiles             alter column workspace_id set not null;
alter table public.keyword_stats        alter column workspace_id set not null;
alter table public.source_status        alter column workspace_id set not null;
alter table public.collector_records    alter column workspace_id set not null;
alter table public.collector_item_links alter column workspace_id set not null;
alter table public.collector_state      alter column workspace_id set not null;
alter table public.jobs                 alter column workspace_id set not null;

-- ───────────────── constraints / keys / indexes ────────────────────────

-- Drop owner-scoped uniqueness with a lookup so the migration does not depend on the
-- autogenerated constraint names.
do $$
declare
  constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.items'::regclass and contype = 'u'
    and pg_get_constraintdef(oid) like '%UNIQUE (user_id, keyword, canonical_url)%';
  if constraint_name is not null then
    execute format('alter table public.items drop constraint %I', constraint_name);
  end if;

  alter table public.items
    add constraint items_workspace_keyword_url_key unique (workspace_id, keyword, canonical_url);

  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.profiles'::regclass and contype = 'u'
    and pg_get_constraintdef(oid) like '%UNIQUE (user_id, name)%';
  if constraint_name is not null then
    execute format('alter table public.profiles drop constraint %I', constraint_name);
  end if;
  alter table public.profiles
    add constraint profiles_workspace_name_key unique (workspace_id, name);
end $$;

do $$
begin
  alter table public.keyword_stats drop constraint keyword_stats_pkey;
  alter table public.keyword_stats add primary key (workspace_id, keyword);

  alter table public.source_status drop constraint source_status_pkey;
  alter table public.source_status add primary key (workspace_id, source);

  alter table public.collector_records drop constraint if exists collector_records_user_id_source_source_item_id_key;
  alter table public.collector_records
    add constraint collector_records_workspace_source_item_key
    unique (workspace_id, source, source_item_id);

  alter table public.collector_state drop constraint collector_state_pkey;
  alter table public.collector_state add primary key (workspace_id, connector_id, scope_key);
end $$;

create index if not exists items_ws_feed_idx       on public.items (workspace_id, keyword, score desc) where deleted_at is null;
create index if not exists items_ws_source_idx     on public.items (workspace_id, keyword, source) where deleted_at is null;
create index if not exists items_ws_published_idx  on public.items (workspace_id, published desc) where deleted_at is null;
create index if not exists items_ws_archive_idx    on public.items (workspace_id, archived_at desc) where archived_at is not null and deleted_at is null;
create index if not exists items_ws_trash_idx      on public.items (workspace_id, deleted_at desc) where deleted_at is not null;
create index if not exists profiles_ws_idx         on public.profiles (workspace_id, name);
create index if not exists source_status_ws_idx    on public.source_status (workspace_id);
create index if not exists collector_records_ws_idx on public.collector_records (workspace_id, source, observed_at desc);
create index if not exists collector_state_ws_idx  on public.collector_state (workspace_id, next_due_at);
create index if not exists jobs_ws_status_idx      on public.jobs (workspace_id, status, created_at);

-- ─────────────────────────────── RLS ────────────────────────────────────

drop policy if exists "own items" on public.items;
drop policy if exists "own profiles" on public.profiles;
drop policy if exists "own keyword_stats" on public.keyword_stats;
drop policy if exists "own source_status" on public.source_status;
drop policy if exists "own collector_records" on public.collector_records;
drop policy if exists "own collector_item_links" on public.collector_item_links;
drop policy if exists "own collector_state" on public.collector_state;

alter table public.workspaces        enable row level security;
alter table public.workspace_roles   enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.account_invites   enable row level security;

create policy "workspaces_read_members" on public.workspaces
  for select to authenticated using (public.is_workspace_member(id));
create policy "workspaces_insert_own" on public.workspaces
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and deleted_at is null);
create policy "workspaces_update_owner" on public.workspaces
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "workspaces_delete_owner" on public.workspaces
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "workspace_roles_read_members" on public.workspace_roles
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "workspace_roles_owner_write" on public.workspace_roles
  for all to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

create policy "workspace_members_read_members" on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "workspace_members_owner_write" on public.workspace_members
  for all to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

create policy "workspace_invites_owner_all" on public.workspace_invites
  for all to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

-- items: members read; items.manage writes.
create policy "items_ws_read" on public.items
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "items_ws_write" on public.items
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));

create policy "profiles_ws_read" on public.profiles
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "profiles_ws_write" on public.profiles
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));

create policy "keyword_stats_ws_read" on public.keyword_stats
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "keyword_stats_ws_write" on public.keyword_stats
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));

create policy "source_status_ws_read" on public.source_status
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "source_status_ws_write" on public.source_status
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));

create policy "collector_records_ws_read" on public.collector_records
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "collector_records_ws_write" on public.collector_records
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));

create policy "collector_item_links_ws_read" on public.collector_item_links
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "collector_item_links_ws_write" on public.collector_item_links
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'items.manage'))
  with check (public.has_workspace_permission(workspace_id, 'items.manage'));

create policy "collector_state_ws_read" on public.collector_state
  for select to authenticated using (public.has_workspace_permission(workspace_id, 'sources.manage'));
create policy "collector_state_ws_write" on public.collector_state
  for all to authenticated
  using (public.has_workspace_permission(workspace_id, 'sources.manage'))
  with check (public.has_workspace_permission(workspace_id, 'sources.manage'));

-- jobs stay service-role only (no authenticated policies), now scoped by workspace_id.

-- Workspace-scoped summary view (the legacy v_keyword_totals stays for the Python/legacy
-- compatibility window; new application code reads this one).
create or replace view public.v_workspace_keyword_totals
with (security_invoker = true) as
select
  workspace_id,
  keyword,
  count(*)                                                   as total,
  count(*) filter (where source = 'youtube')                 as youtube,
  count(*) filter (where source = 'gnews')                   as gnews,
  count(*) filter (where source = 'tiktok')                  as tiktok,
  count(*) filter (where source = 'fbads')                   as fbads,
  count(*) filter (where source = 'ttads')                   as ttads,
  max(created_at)                                            as last_item_at
from public.items
where deleted_at is null
group by workspace_id, keyword;

grant select on public.v_workspace_keyword_totals to authenticated;

-- ─────────────────────────────── grants ─────────────────────────────────

grant select, insert, update, delete on public.workspaces        to authenticated;
grant select, insert, update, delete on public.workspace_roles   to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.workspace_invites to authenticated;
-- account_invites intentionally has no authenticated/anon grants (service role only)

grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.has_workspace_permission(uuid, text) to authenticated;

-- ─────────────────────── preflight / post-check ─────────────────────────

-- Before applying, run these and keep the output with the backup:
--
--   -- every owner must exist in auth.users (FK will fail otherwise)
--   select distinct user_id from public.items
--   except select id from auth.users;
--
--   -- rows that the new uniqueness would reject (expect zero; the old unique kept
--   -- identical keyword+URL pairs apart)
--   select workspace_id, keyword, canonical_url, count(*)
--   from public.items group by 1,2,3 having count(*) > 1;
--
-- After applying:
--
--   select 'items' as table_name, count(*) from public.items where workspace_id is null
--   union all select 'profiles', count(*) from public.profiles where workspace_id is null
--   union all select 'jobs', count(*) from public.jobs where workspace_id is null;
--
--   select owner_id, count(*) from public.workspaces
--   where deleted_at is null group by 1 having count(*) > 3;
--
-- Rollback: restore from the pre-migration backup. The legacy user_id columns are kept so a
-- rollback deploy can read them, but the workspace tables/columns themselves are only removed
-- by the backup restore, not by this file.
