-- Device attempt recovery and cancellation acknowledgement. Append-only.
--
-- A device attempt can disappear: the customer closes the app, the machine sleeps, or the
-- browser crashes. Nothing else may take that job (owner workers filter execution_target),
-- so the agent itself recovers its expired attempts on the next claim. Cancellation is only
-- requested while an attempt runs; the agent acknowledges that it stopped, which is the only
-- point where the row becomes terminal. Both functions are service-role only and revoke the
-- Supabase default anon/authenticated grants explicitly.

-- Recover expired running attempts for one authorized device. Cancelled attempts become
-- cancelled; attempts at the automatic limit become a terminal error; anything else goes
-- back to the queue for the next attempt.
create or replace function public.agent_recover_expired(
  p_device uuid,
  p_user uuid,
  p_workspace uuid,
  p_now timestamptz,
  p_max_attempts integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  expired public.jobs%rowtype;
  recovered integer := 0;
begin
  for expired in
    select * from public.jobs
     where execution_target = 'device'
       and status = 'running'
       and device_id = p_device
       and requested_by = p_user
       and workspace_id = p_workspace
       and (lease_until is null or lease_until <= p_now)
     for update skip locked
  loop
    if expired.cancel_requested then
      update public.jobs
         set status = 'cancelled',
             finished_at = p_now,
             error_reason = 'cancelled',
             lease_owner = null,
             lease_until = null
       where id = expired.id;
    elsif coalesce(expired.attempts, 0) >= greatest(p_max_attempts, 1) then
      update public.jobs
         set status = 'error',
             finished_at = p_now,
             error_reason = 'attempts_exhausted',
             lease_owner = null,
             lease_until = null
       where id = expired.id;
    else
      update public.jobs
         set status = 'queued',
             error_reason = 'attempt_expired',
             attempt_id = null,
             lease_owner = null,
             lease_until = null,
             started_at = null
       where id = expired.id;
    end if;
    recovered := recovered + 1;
  end loop;
  return recovered;
end;
$$;

-- Agent acknowledgement: it observed the cancellation request and stopped the attempt, so
-- the job can become terminal. Fenced by device, attempt, running status and the request.
create or replace function public.agent_cancel_ack(
  p_job_id bigint,
  p_device uuid,
  p_attempt text,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.jobs
     set status = 'cancelled',
         finished_at = p_now,
         error_reason = 'cancelled',
         lease_owner = null,
         lease_until = null
   where id = p_job_id
     and execution_target = 'device'
     and device_id = p_device
     and attempt_id = p_attempt
     and status = 'running'
     and cancel_requested;

  return found;
end;
$$;

revoke all on function public.agent_recover_expired(uuid, uuid, uuid, timestamptz, integer)
  from public;
revoke all on function public.agent_recover_expired(uuid, uuid, uuid, timestamptz, integer)
  from anon, authenticated;
grant execute on function public.agent_recover_expired(uuid, uuid, uuid, timestamptz, integer)
  to service_role;

revoke all on function public.agent_cancel_ack(bigint, uuid, text, timestamptz) from public;
revoke all on function public.agent_cancel_ack(bigint, uuid, text, timestamptz)
  from anon, authenticated;
grant execute on function public.agent_cancel_ack(bigint, uuid, text, timestamptz)
  to service_role;
