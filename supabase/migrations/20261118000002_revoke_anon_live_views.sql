-- Close the public anon read path on the retired live views (owner approved 2026-11-18).
--
-- Proof run 2026-11-18: the prod anon key (public by design inside the web bundle) can
-- select every workspace's items through these security-definer views without login.
-- The live variant is retired (LIVE_RETIRED=1); no supported deployment reads them.
-- If the live rollback mode (LIVE_READ_ANON=1) is ever re-enabled, re-grant select first.
--
-- Append-only: do not edit 20261112000000_live_read_views.sql.

revoke select on public.live_items from anon;
revoke select on public.live_source_status from anon;
