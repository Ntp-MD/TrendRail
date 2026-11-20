-- Append-only columns for the durable agent store. The hashed/indexed columns stay as the
-- lookup keys; the full row is kept as JSONB so protocol fields can evolve without rewrites.

alter table public.agent_pairings
  add column if not exists payload jsonb not null default '{}'::jsonb;

alter table public.agent_devices
  add column if not exists payload jsonb not null default '{}'::jsonb;

alter table public.agent_access_tokens
  add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists agent_pairings_secret_idx
  on public.agent_pairings (polling_secret_hash);
