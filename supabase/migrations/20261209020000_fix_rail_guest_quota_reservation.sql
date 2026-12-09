-- Repair for rail guest quota reservations: qualify used_count reads with
-- the insert target alias so the upsert is unambiguous. Replaces only the
-- RPC; the table and every existing quota row are left untouched.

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

  insert into public.rail_guest_quota as quota (ip_hash, quota_day, used_count, updated_at)
  values (p_ip_hash, p_day, 1, now())
  on conflict (ip_hash, quota_day) do update
    set used_count = quota.used_count + 1,
        updated_at = now()
    where quota.used_count < v_limit
  returning quota.used_count into v_used_count;

  return v_used_count is not null;
end;
$$;

revoke all on function public.reserve_rail_guest_quota(text, date, integer) from public, anon, authenticated;
grant execute on function public.reserve_rail_guest_quota(text, date, integer) to service_role;
