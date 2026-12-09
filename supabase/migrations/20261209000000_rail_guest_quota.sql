-- Rail guest quota: durable IP-hashed daily quota for Guest Widget traffic.
-- Service-role only; clients reach it solely through the atomic reserve RPC.

create table if not exists public.rail_guest_quota (
  ip_hash text not null,
  quota_day date not null,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, quota_day)
);

alter table public.rail_guest_quota enable row level security;
revoke all on public.rail_guest_quota from public, anon, authenticated;
grant select, insert, update, delete on public.rail_guest_quota to service_role;

create or replace function public.reserve_rail_guest_quota(
  p_ip_hash text,
  p_day date,
  p_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 10000);
  v_used_count integer;
begin
  if p_ip_hash is null or btrim(p_ip_hash) = '' then
    raise exception 'invalid guest ip hash';
  end if;

  if p_day is null then
    raise exception 'invalid guest quota day';
  end if;

  insert into public.rail_guest_quota (ip_hash, quota_day, used_count, updated_at)
  values (p_ip_hash, p_day, 1, now())
  on conflict (ip_hash, quota_day) do update
    set used_count = used_count + 1,
        updated_at = now()
    where used_count < v_limit
  returning used_count into v_used_count;

  return v_used_count is not null;
end;
$$;

revoke all on function public.reserve_rail_guest_quota(text, date, integer) from public, anon, authenticated;
grant execute on function public.reserve_rail_guest_quota(text, date, integer) to service_role;
