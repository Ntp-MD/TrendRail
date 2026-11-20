-- Device runtime contracts. Append-only: pairing lifecycle, credential/token issuance, device
-- heartbeat, per-device source readiness, and source-generalized fenced claim/completion.
-- Every function is service-role only: no public execution, fixed search path.

-- Pairing exchange is a separate state from approval/consumption so one signed-in approval
-- can be polled once and then exchanged for a durable device credential exactly once.
alter table public.agent_pairings add column if not exists exchanged_at timestamptz;
alter table public.agent_access_tokens add column if not exists revoked_at timestamptz;

create table if not exists public.agent_source_connections (
  device_id uuid not null references public.agent_devices (id) on delete cascade,
  source text not null,
  state text not null check (
    state in ('ready', 'login_required', 'challenge', 'unsupported', 'unknown')
  ),
  reason_code text not null default '',
  verified_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (device_id, source)
);

alter table public.agent_source_connections enable row level security;

create index if not exists agent_source_connections_device_idx
  on public.agent_source_connections (device_id);

-- Approval binds the pairing to the verified session and creates the device row in one
-- conditional statement. A replayed, expired or already-approved code matches no row.
create or replace function public.agent_approve_pairing(
  p_code_hash text,
  p_user uuid,
  p_workspace uuid,
  p_device uuid,
  p_now timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pairing public.agent_pairings%rowtype;
begin
  update public.agent_pairings
     set approved_at = p_now,
         consumed_at = p_now,
         user_id = p_user,
         workspace_id = p_workspace,
         device_id = p_device
   where code_hash = p_code_hash
     and approved_at is null
     and consumed_at is null
     and expires_at > p_now
   returning * into pairing;

  if not found then
    return null;
  end if;

  insert into public.agent_devices (id, user_id, workspace_id, label)
  values (pairing.device_id, pairing.user_id, pairing.workspace_id, pairing.device_label)
  on conflict (id) do nothing;

  return jsonb_build_object(
    'codeHash', pairing.code_hash,
    'secretHash', pairing.polling_secret_hash,
    'label', pairing.device_label,
    'expiresAt', (extract(epoch from pairing.expires_at) * 1000)::bigint,
    'approved', true,
    'consumed', true,
    'exchanged', false,
    'userId', pairing.user_id,
    'workspaceId', pairing.workspace_id,
    'deviceId', pairing.device_id
  );
end;
$$;

-- Consume an approved pairing by its polling secret. Single use: exchanged_at is set in the
-- same conditional update that returns the bound scope.
create or replace function public.agent_consume_pairing(
  p_secret_hash text,
  p_now timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pairing public.agent_pairings%rowtype;
begin
  update public.agent_pairings
     set exchanged_at = p_now
   where polling_secret_hash = p_secret_hash
     and approved_at is not null
     and consumed_at is not null
     and exchanged_at is null
     and expires_at > p_now
   returning * into pairing;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'deviceId', pairing.device_id,
    'userId', pairing.user_id,
    'workspaceId', pairing.workspace_id,
    'label', pairing.device_label
  );
end;
$$;

-- Durable credential for one paired device (hashed on the server).
create or replace function public.agent_issue_credential(
  p_device uuid,
  p_credential_hash text,
  p_expires timestamptz,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.agent_devices
     set credential_hash = p_credential_hash,
         credential_expires_at = p_expires,
         last_seen_at = p_now
   where id = p_device
     and revoked_at is null;

  return found;
end;
$$;

-- Short-lived access token. Expired/revoked tokens are pruned and the oldest live tokens are
-- revoked when the per-device cap is exceeded, so an overlapping exchange cannot invalidate
-- the token the agent is currently using.
create or replace function public.agent_issue_token(
  p_device uuid,
  p_token_hash text,
  p_expires timestamptz,
  p_now timestamptz,
  p_max_live integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  live_count integer;
  excess integer;
begin
  if not exists (
    select 1 from public.agent_devices where id = p_device and revoked_at is null
  ) then
    return false;
  end if;

  delete from public.agent_access_tokens
   where device_id = p_device
     and (expires_at <= p_now or revoked_at is not null);

  select count(*) into live_count
    from public.agent_access_tokens
   where device_id = p_device;

  excess := live_count - greatest(p_max_live, 1) + 1;
  if excess > 0 then
    update public.agent_access_tokens
       set revoked_at = p_now
     where id in (
       select id from public.agent_access_tokens
        where device_id = p_device
        order by created_at
        limit excess
     );
  end if;

  insert into public.agent_access_tokens (device_id, token_hash, expires_at)
  values (p_device, p_token_hash, p_expires);

  return true;
end;
$$;

-- Heartbeat: device-local availability only. The owner worker heartbeat never updates this.
create or replace function public.agent_heartbeat(
  p_device uuid,
  p_now timestamptz,
  p_app_version text,
  p_capabilities jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  device public.agent_devices%rowtype;
begin
  update public.agent_devices
     set last_seen_at = p_now,
         app_version = coalesce(nullif(p_app_version, ''), app_version),
         capabilities = coalesce(p_capabilities, capabilities)
   where id = p_device
   returning * into device;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'paused', device.paused,
    'revoked', device.revoked_at is not null
  );
end;
$$;

-- Per-device source readiness. The workspace-wide source_connections table is untouched.
create or replace function public.agent_set_source_state(
  p_device uuid,
  p_source text,
  p_state text,
  p_reason text,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.agent_devices where id = p_device and revoked_at is null
  ) then
    return false;
  end if;

  insert into public.agent_source_connections
    (device_id, source, state, reason_code, verified_at, updated_at)
  values (p_device, p_source, p_state, left(coalesce(p_reason, ''), 48), p_now, p_now)
  on conflict (device_id, source) do update
    set state = excluded.state,
        reason_code = excluded.reason_code,
        verified_at = excluded.verified_at,
        updated_at = excluded.updated_at;

  return true;
end;
$$;

create or replace function public.agent_set_device_paused(
  p_device uuid,
  p_paused boolean,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.agent_devices
     set paused = p_paused
   where id = p_device
     and revoked_at is null;

  return found;
end;
$$;

create or replace function public.agent_revoke_device(
  p_device uuid,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.agent_devices
     set revoked_at = coalesce(revoked_at, p_now),
         credential_hash = null,
         credential_expires_at = null
   where id = p_device;

  update public.agent_access_tokens
     set revoked_at = p_now
   where device_id = p_device
     and revoked_at is null;

  return found;
end;
$$;

-- Replace the Phase 3 claim with a targeted claim. The device may name the queued job it
-- found, but the SQL still fences device, requester, workspace and queued status.
drop function if exists public.agent_claim_job(uuid, uuid, uuid, text, timestamptz);

create or replace function public.agent_claim_job(
  p_device uuid,
  p_user uuid,
  p_workspace uuid,
  p_attempt text,
  p_lease_until timestamptz,
  p_job_id bigint default null
)
returns public.jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed public.jobs;
begin
  update public.jobs j
     set status = 'running',
         started_at = now(),
         attempt_id = p_attempt,
         lease_owner = p_device::text,
         lease_until = p_lease_until,
         attempts = coalesce(j.attempts, 0) + 1,
         error_reason = null
   where j.id = (
      select j2.id from public.jobs j2
       where j2.execution_target = 'device'
         and j2.status = 'queued'
         and j2.device_id = p_device
         and j2.requested_by = p_user
         and j2.workspace_id = p_workspace
         and (p_job_id is null or j2.id = p_job_id)
       order by j2.created_at
       limit 1
       for update skip locked
   )
   returning j.* into claimed;
  return claimed;
end;
$$;

revoke all on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz, bigint)
  from public;
grant execute on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz, bigint)
  to service_role;

-- Source-generalized completion. The browser source comes from the stored job payload, the
-- item URLs must belong to that source, and persisted counts come from the actual inserts.
create or replace function public.agent_complete_job(
  p_job_id bigint,
  p_device uuid,
  p_attempt text,
  p_receipt text,
  p_digest text,
  p_items jsonb,
  p_now timestamptz
)
returns table (accepted integer, receipt_id text, replay boolean, conflict boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  job_row public.jobs%rowtype;
  stored jsonb;
  v_source text;
  inserted_count integer := 0;
begin
  select * into job_row from public.jobs where id = p_job_id for update;
  if not found then
    return query select 0, '', false, true;
    return;
  end if;

  -- Device, attempt and target are the identity of the write. A replayed receipt is valid
  -- even after the job turned terminal, so the receipt check precedes the status/lease fences.
  if job_row.execution_target <> 'device'
     or job_row.device_id <> p_device
     or job_row.attempt_id <> p_attempt then
    return query select 0, '', false, true;
    return;
  end if;

  stored := job_row.completion_receipt;
  if stored is not null and stored->>'receipt_id' = p_receipt then
    if stored->>'digest' <> p_digest then
      return query select 0, p_receipt, false, true;
      return;
    end if;
    return query select coalesce((stored->>'inserted')::integer, 0), p_receipt, true, false;
    return;
  end if;

  if job_row.status <> 'running'
     or job_row.cancel_requested
     or job_row.lease_until is null
     or p_now >= job_row.lease_until then
    return query select 0, '', false, true;
    return;
  end if;

  v_source := coalesce(job_row.payload->>'source', job_row.payload->'sources'->>0);
  if v_source not in ('tiktok', 'fbads', 'ttads') then
    return query select 0, '', false, true;
    return;
  end if;

  insert into public.items (
    workspace_id, user_id, keyword, source, title, url, canonical_url,
    body, author, score, views, metric, published, created_at
  )
  select
    job_row.workspace_id,
    job_row.requested_by,
    left(coalesce(job_row.payload->>'q', ''), 200),
    v_source,
    left(coalesce(item->>'title', ''), 500),
    item->>'url',
    item->>'url',
    left(coalesce(item->>'body', ''), 2000),
    left(coalesce(item->>'author', ''), 200),
    greatest(coalesce((item->>'score')::bigint, 0), 0),
    case when item->>'views' ~ '^[0-9]{1,18}$' then (item->>'views')::bigint else null end,
    case when item->>'metric' in ('views', 'plays', 'likes') then item->>'metric' else null end,
    case
      when item->>'published' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (item->>'published')::timestamptz
      else null
    end,
    p_now
  from jsonb_array_elements(p_items) as item
  where length(item->>'url') between 1 and 2048
    and length(coalesce(item->>'title', '')) <= 500
    and (
      (v_source = 'tiktok' and (
        item->>'url' like 'https://www.tiktok.com/%' or item->>'url' like 'https://tiktok.com/%'
      ))
      or (v_source = 'fbads' and (
        item->>'url' like 'https://www.facebook.com/ads/library/%'
        or item->>'url' like 'https://facebook.com/ads/library/%'
      ))
      or (v_source = 'ttads' and (
        item->>'url' like 'https://ads.tiktok.com/%'
        or item->>'url' like 'https://www.tiktok.com/business/creativecenter/%'
      ))
    )
  on conflict do nothing;

  get diagnostics inserted_count = row_count;

  update public.jobs
     set status = 'done',
         finished_at = p_now,
         progress = inserted_count,
         total = inserted_count,
         completion_receipt = jsonb_build_object(
           'receipt_id', p_receipt,
           'digest', p_digest,
           'inserted', inserted_count
         )
   where id = p_job_id;

  return query select inserted_count, p_receipt, false, false;
end;
$$;

revoke all on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz)
  from public;
grant execute on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz)
  to service_role;

-- Pairing, credential and device lifecycle functions are privileged service-role only.
revoke all on function public.agent_approve_pairing(text, uuid, uuid, uuid, timestamptz) from public;
grant execute on function public.agent_approve_pairing(text, uuid, uuid, uuid, timestamptz) to service_role;

revoke all on function public.agent_consume_pairing(text, timestamptz) from public;
grant execute on function public.agent_consume_pairing(text, timestamptz) to service_role;

revoke all on function public.agent_issue_credential(uuid, text, timestamptz, timestamptz) from public;
grant execute on function public.agent_issue_credential(uuid, text, timestamptz, timestamptz) to service_role;

revoke all on function public.agent_issue_token(uuid, text, timestamptz, timestamptz, integer) from public;
grant execute on function public.agent_issue_token(uuid, text, timestamptz, timestamptz, integer) to service_role;

revoke all on function public.agent_heartbeat(uuid, timestamptz, text, jsonb) from public;
grant execute on function public.agent_heartbeat(uuid, timestamptz, text, jsonb) to service_role;

revoke all on function public.agent_set_source_state(uuid, text, text, text, timestamptz) from public;
grant execute on function public.agent_set_source_state(uuid, text, text, text, timestamptz) to service_role;

revoke all on function public.agent_set_device_paused(uuid, boolean, timestamptz) from public;
grant execute on function public.agent_set_device_paused(uuid, boolean, timestamptz) to service_role;

revoke all on function public.agent_revoke_device(uuid, timestamptz) from public;
grant execute on function public.agent_revoke_device(uuid, timestamptz) to service_role;
