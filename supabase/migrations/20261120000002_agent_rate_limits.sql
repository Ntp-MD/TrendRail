-- Durable rate limiting for /api/agent/v1 machine endpoints. Append-only.
-- The counter is service-role only; anon/authenticated have no grants or policies.

create table if not exists public.agent_rate_limits (
  key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.agent_rate_limits enable row level security;

-- One atomic call decides allowance and advances the counter. A transaction-level
-- advisory lock serializes concurrent requests for the same key.
create or replace function public.agent_rate_limit(
  p_key text,
  p_now timestamptz,
  p_limit integer,
  p_window_ms integer
)
returns table (allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_count integer;
  current_reset timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));

  select count, reset_at into current_count, current_reset
    from public.agent_rate_limits
   where key = p_key;

  if current_reset is null or p_now >= current_reset then
    insert into public.agent_rate_limits (key, count, reset_at, updated_at)
    values (p_key, 1, p_now + (p_window_ms || ' milliseconds')::interval, p_now)
    on conflict (key) do update
      set count = 1,
          reset_at = excluded.reset_at,
          updated_at = excluded.updated_at;
    return query select true, 0;
    return;
  end if;

  if current_count >= p_limit then
    return query select false, greatest(1, ceil(extract(epoch from (current_reset - p_now)))::integer);
    return;
  end if;

  update public.agent_rate_limits
     set count = current_count + 1, updated_at = p_now
   where key = p_key;
  return query select true, 0;
end;
$$;

revoke all on function public.agent_rate_limit(text, timestamptz, integer, integer) from public;
grant execute on function public.agent_rate_limit(text, timestamptz, integer, integer) to service_role;
