-- A distinct target keeps Vercel jobs invisible to legacy server/device claim and recovery queries.
alter table public.jobs
  drop constraint jobs_execution_target_check,
  drop constraint jobs_device_scope_check,
  add constraint jobs_execution_target_check check (execution_target in ('server', 'device', 'hosted')),
  add constraint jobs_device_scope_check check (
    execution_target = 'server'
    or (
      execution_target = 'device'
      and workspace_id is not null and requested_by is not null and device_id is not null
      and kind = 'fetch'
    )
    or (
      execution_target = 'hosted'
      and workspace_id is not null and requested_by is not null and device_id is null
      and kind = 'fetch'
    )
  );
