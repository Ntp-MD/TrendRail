-- Source connections: constrain setup_kind to the three classifier values
-- used by the UI registry (none / session / byok). Append-only; do not edit
-- 20261118000000_source_connections.sql.

alter table public.source_connections
  add constraint source_connections_setup_kind_check
  check (setup_kind in ('none', 'session', 'byok'));
