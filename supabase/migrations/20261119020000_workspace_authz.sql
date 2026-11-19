-- Workspace authorization hardening for audit findings 01, 03 and 19.
--
-- Append-only: applies on top of 20261115000000_workspaces.sql. No table rewrites; every
-- change is a create-or-replace function or a policy replacement.
--
-- 01 Admission: only an account that consumed a platform account invite may provision a
--    workspace through the authenticated/PostgREST path. The application creates workspaces
--    with the service role, whose requests carry no auth.uid() claim, so the guard below
--    constrains direct authenticated inserts without touching normal web provisioning.
-- 03 Invite claim: claim_workspace_invite() consumes the invite with a conditional UPDATE
--    that returns the row, and inserts the membership in the same transaction. A second
--    concurrent acceptance matches no row and admits nobody; a failed insert rolls the
--    claim back so a revoked, expired or failing acceptance never grants membership.
-- 19 Limits: the owned and shared slot assertions take a per-account transaction advisory
--    lock before counting, so concurrent inserts (including restore paths) serialize instead
--    of both observing the same free slot.

-- ───────────────────────── 01 account admission ─────────────────────────

create or replace function public.is_admitted_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.account_invites
    where claimed_by = p_user and used_at is not null
  );
$$;

revoke all on function public.is_admitted_account(uuid) from public;
grant execute on function public.is_admitted_account(uuid) to authenticated;

-- The provisioning trigger runs after this check; block the insert before any workspace row
-- or owner membership exists.
drop policy if exists "workspaces_insert_own" on public.workspaces;
create policy "workspaces_insert_own" on public.workspaces
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and deleted_at is null
    and public.is_admitted_account((select auth.uid()))
  );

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
    -- Direct authenticated provisioning must come from an admitted account. Service-role
    -- requests (the web app and local workers) have no uid claim and pass this guard.
    if (select auth.uid()) is not null
       and not public.is_admitted_account((select auth.uid())) then
      raise exception 'workspace_provisioning_invite_required' using errcode = 'P0001';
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

-- ───────────────────────── 19 serialized limits ─────────────────────────

create or replace function public.assert_owned_workspace_limit(p_user uuid, p_exclude uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used int;
begin
  -- One transaction-scoped lock per account: owned and shared slot checks for the same
  -- account serialize, and the lock is released at commit.
  perform pg_advisory_xact_lock(
    hashtextextended('trendrail.workspace-limits:' || p_user::text, 0)
  );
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
  perform pg_advisory_xact_lock(
    hashtextextended('trendrail.workspace-limits:' || p_user::text, 0)
  );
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
-- The per-account assertions lock; order the members so concurrent restores take the locks
-- in a stable order instead of deadlocking.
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
    order by user_id
  loop
    perform public.assert_shared_workspace_limit(member.user_id, p_workspace);
  end loop;
end $$;

-- ───────────────────────── 03 atomic invite claim ────────────────────────

create or replace function public.claim_workspace_invite(
  p_token_hash text,
  p_user_id uuid,
  p_email text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_invite    uuid;
  claimed_workspace uuid;
  claimed_role      uuid;
  created_by_invite uuid;
begin
  if p_token_hash is null or p_user_id is null then
    raise exception 'workspace_invite_not_claimable' using errcode = 'P0001';
  end if;

  -- Exactly one concurrent caller matches an unused, unrevoked, unexpired invite whose email
  -- lock allows this account. The row lock holds until the transaction ends.
  update public.workspace_invites
  set used_at = now()
  where token_hash = p_token_hash
    and used_at is null
    and revoked_at is null
    and expires_at > now()
    and (email is null or lower(email) = lower(p_email))
  returning id, workspace_id, role_id, created_by
  into claimed_invite, claimed_workspace, claimed_role, created_by_invite;

  if claimed_invite is null then
    raise exception 'workspace_invite_not_claimable' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.workspaces
    where id = claimed_workspace and deleted_at is null
  ) then
    raise exception 'workspace_invite_not_claimable' using errcode = 'P0001';
  end if;

  -- Membership is granted only after the claim matched. Any failure below (shared limit,
  -- duplicate member, role mismatch) aborts the transaction and leaves the invite unused.
  insert into public.workspace_members (
    workspace_id, user_id, role_id, is_owner, status, invited_by
  ) values (
    claimed_workspace, p_user_id, claimed_role, false, 'active', created_by_invite
  );

  return claimed_workspace;
end $$;

-- Service-role only: the web action validates the token and calls this through the admin
-- client. Authenticated callers cannot claim invites directly.
revoke all on function public.claim_workspace_invite(text, uuid, text) from public;
grant execute on function public.claim_workspace_invite(text, uuid, text) to service_role;
