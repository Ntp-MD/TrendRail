-- Transaction-scoped regression for rail guest quota reservations.
-- Run against a disposable PostgreSQL with the original guest-quota migration,
-- the seeded row ('quota-regression-existing', DATE '2040-01-10', 1), and the
-- repair migration applied:
--   psql -v ON_ERROR_STOP=1 -f tests/sql/rail_guest_quota_reservation.sql
-- Every mismatch (including NULL) raises, and the final rollback discards the
-- fresh rows created here. Reservations run as service_role; counts are then
-- checked after resetting the role so they read as the table owner.

\set ON_ERROR_STOP on

begin;

-- The seeded row must survive the repair migration with its count intact.
do $$
declare
  v_count integer;
begin
  select used_count into v_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-existing'
    and quota_day = date '2040-01-10';
  if v_count is distinct from 1 then
    raise exception 'seeded quota row must survive with used_count 1, got %', v_count;
  end if;
end $$;

-- First reservation for a fresh hash starts the day at 1.
set local role service_role;
do $$
declare
  v_reserved boolean;
begin
  v_reserved := public.reserve_rail_guest_quota('quota-regression-fresh', date '2040-01-11', 2);
  if v_reserved is distinct from true then
    raise exception 'first reservation must return true, got %', v_reserved;
  end if;
end $$;
reset role;

do $$
declare
  v_count integer;
begin
  select used_count into v_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-fresh'
    and quota_day = date '2040-01-11';
  if v_count is distinct from 1 then
    raise exception 'first reservation must leave used_count 1, got %', v_count;
  end if;
end $$;

-- Second reservation on the same day increments to 2.
set local role service_role;
do $$
declare
  v_reserved boolean;
begin
  v_reserved := public.reserve_rail_guest_quota('quota-regression-fresh', date '2040-01-11', 2);
  if v_reserved is distinct from true then
    raise exception 'second reservation must return true, got %', v_reserved;
  end if;
end $$;
reset role;

do $$
declare
  v_count integer;
begin
  select used_count into v_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-fresh'
    and quota_day = date '2040-01-11';
  if v_count is distinct from 2 then
    raise exception 'second reservation must leave used_count 2, got %', v_count;
  end if;
end $$;

-- Third reservation exceeds the limit of 2 and must not increment.
set local role service_role;
do $$
declare
  v_reserved boolean;
begin
  v_reserved := public.reserve_rail_guest_quota('quota-regression-fresh', date '2040-01-11', 2);
  if v_reserved is distinct from false then
    raise exception 'third reservation must return false, got %', v_reserved;
  end if;
end $$;
reset role;

do $$
declare
  v_count integer;
begin
  select used_count into v_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-fresh'
    and quota_day = date '2040-01-11';
  if v_count is distinct from 2 then
    raise exception 'rejected reservation must leave used_count 2, got %', v_count;
  end if;
end $$;

-- The next quota day starts fresh at 1 while the prior day stays at 2 and the
-- seeded row still survives with used_count 1.
set local role service_role;
do $$
declare
  v_reserved boolean;
begin
  v_reserved := public.reserve_rail_guest_quota('quota-regression-fresh', date '2040-01-12', 2);
  if v_reserved is distinct from true then
    raise exception 'next-day reservation must return true, got %', v_reserved;
  end if;
end $$;
reset role;

do $$
declare
  v_next_day_count integer;
  v_prior_day_count integer;
  v_seeded_count integer;
begin
  select used_count into v_next_day_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-fresh'
    and quota_day = date '2040-01-12';
  if v_next_day_count is distinct from 1 then
    raise exception 'next-day reservation must leave used_count 1, got %', v_next_day_count;
  end if;

  select used_count into v_prior_day_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-fresh'
    and quota_day = date '2040-01-11';
  if v_prior_day_count is distinct from 2 then
    raise exception 'prior day must still have used_count 2, got %', v_prior_day_count;
  end if;

  select used_count into v_seeded_count
  from public.rail_guest_quota
  where ip_hash = 'quota-regression-existing'
    and quota_day = date '2040-01-10';
  if v_seeded_count is distinct from 1 then
    raise exception 'seeded quota row must still have used_count 1, got %', v_seeded_count;
  end if;
end $$;

rollback;
