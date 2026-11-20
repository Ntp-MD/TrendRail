-- Phase 3 job targeting. Append-only; existing rows stay on the server path.
-- Device work is fenced by device, requester, workspace, attempt and lease. Privileged
-- functions are service-role only: no public execution, fixed search path.

alter table public.jobs
  add column if not exists execution_target text not null default 'server',
  add column if not exists device_id uuid references public.agent_devices (id),
  add column if not exists requested_by uuid,
  add column if not exists attempt_id text,
  add column if not exists error_reason text,
  add column if not exists completion_receipt jsonb;

alter table public.jobs
  add constraint jobs_execution_target_check check (execution_target in ('server', 'device'));

-- Device jobs carry workspace, requester, device and a supported kind.
alter table public.jobs
  add constraint jobs_device_scope_check check (
    execution_target = 'server'
    or (
      workspace_id is not null
      and requested_by is not null
      and device_id is not null
      and kind in ('fetch')
    )
  );

-- Index for queued device jobs and a partial unique index for one running job per device.
create index if not exists jobs_queued_device_idx
  on public.jobs (device_id, created_at)
  where execution_target = 'device' and status = 'queued';

create unique index if not exists jobs_one_running_per_device_idx
  on public.jobs (device_id)
  where execution_target = 'device' and status = 'running';

-- Atomic claim: only the device's own queued job for its authorized requester is claimed.
create or replace function public.agent_claim_job(
  p_device uuid,
  p_user uuid,
  p_workspace uuid,
  p_attempt text,
  p_lease_until timestamptz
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
         attempts = coalesce(j.attempts, 0) + 1
   where j.id = (
      select j2.id from public.jobs j2
       where j2.execution_target = 'device'
         and j2.status = 'queued'
         and j2.device_id = p_device
         and j2.requested_by = p_user
         and j2.workspace_id = p_workspace
       order by j2.created_at
       limit 1
       for update skip locked
   )
   returning j.* into claimed;
  return claimed;
end;
$$;

revoke all on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz) from public;
grant execute on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz) to service_role;
