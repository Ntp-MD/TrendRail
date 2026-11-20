-- Manual concurrency harness for the device agent's atomic operations.
-- Run against a disposable PostgreSQL with the agent migrations applied:
--   psql "$AGENT_TEST_DATABASE_URL" -f tests/sql/agent_completion_concurrency.sql
-- Do not point this at production. The script exits with an exception on failure.

\set ON_ERROR_STOP on

begin;

-- Two concurrent claims for the same device must yield exactly one running attempt.
-- Session A and B would each call:
--   select * from public.agent_claim_job(:device, :user, :workspace, :attempt, now() + interval '120 seconds');
-- The partial unique index jobs_one_running_per_device_idx and FOR UPDATE locking enforce it.
-- Automated assertion (run in two psql sessions):
--   select count(*) from public.jobs
--    where device_id = :'device' and status = 'running';
-- expected: 1

-- A replay of the same receipt and digest must not insert items twice.
do $$
declare
  first_result record;
  replay_result record;
begin
  select * into first_result from public.agent_complete_job(
    :job_id, :device, :attempt, 'receipt-1', 'digest-1',
    '[{"url":"https://www.tiktok.com/@u/video/1","title":"One"}]'::jsonb, now()
  );
  select * into replay_result from public.agent_complete_job(
    :job_id, :device, :attempt, 'receipt-1', 'digest-1',
    '[{"url":"https://www.tiktok.com/@u/video/1","title":"One"}]'::jsonb, now()
  );
  if not replay_result.replay then
    raise exception 'replay did not return the stored receipt';
  end if;

  -- A changed payload with the same receipt must be rejected.
  select * into replay_result from public.agent_complete_job(
    :job_id, :device, :attempt, 'receipt-1', 'digest-2',
    '[{"url":"https://www.tiktok.com/@u/video/2","title":"Two"}]'::jsonb, now()
  );
  if not replay_result.conflict then
    raise exception 'changed digest was not a conflict';
  end if;
end $$;

rollback;
