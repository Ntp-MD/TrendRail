-- One transaction per device completion. Append-only; service role only.
-- The job row is locked before authorization is re-checked, so cancel/complete races have
-- one winner and late writes from a superseded attempt cannot persist items.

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
begin
  select * into job_row from public.jobs where id = p_job_id for update;
  if not found then
    return query select 0, '', false, true;
    return;
  end if;

  if job_row.execution_target <> 'device'
     or job_row.device_id <> p_device
     or job_row.attempt_id <> p_attempt
     or job_row.status <> 'running'
     or job_row.cancel_requested
     or job_row.lease_until is null
     or p_now >= job_row.lease_until then
    return query select 0, '', false, true;
    return;
  end if;

  stored := job_row.completion_receipt;
  if stored is not null and stored->>'receipt_id' = p_receipt then
    if stored->>'digest' <> p_digest then
      return query select 0, p_receipt, false, true;
      return;
    end if;
    return query select (stored->>'inserted')::integer, p_receipt, true, false;
    return;
  end if;

  insert into public.items (
    workspace_id, user_id, keyword, source, title, url, canonical_url, created_at
  )
  select
    job_row.workspace_id,
    job_row.requested_by,
    coalesce(job_row.payload->>'q', ''),
    'tiktok',
    left(coalesce(item->>'title', ''), 500),
    item->>'url',
    item->>'url',
    p_now
  from jsonb_array_elements(p_items) as item
  where item->>'url' like 'https://www.tiktok.com/%'
     or item->>'url' like 'https://tiktok.com/%'
  on conflict do nothing;

  update public.jobs
     set status = 'done',
         finished_at = p_now,
         completion_receipt = jsonb_build_object(
           'receipt_id', p_receipt,
           'digest', p_digest,
           'inserted', (select count(*)::integer from jsonb_array_elements(p_items))
         )
   where id = p_job_id;

  return query select (select count(*)::integer from jsonb_array_elements(p_items)), p_receipt, false, false;
end;
$$;

revoke all on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz) from public;
grant execute on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz) to service_role;
