-- AI follow-ups: profile (per-workspace business context), quota
-- (per-workspace byte cap set by the owner), swot (cached SWOT analyses).
--
-- Extends the ai_outputs.kind check only; table, RLS (member read,
-- service-role writes) and the unique (workspace_id,kind,scope_key) contract
-- are unchanged. scope_key conventions: 'default' for profile and quota
-- (one row per workspace), conclusion-style fingerprint for swot.

alter table public.ai_outputs drop constraint if exists ai_outputs_kind_check;

alter table public.ai_outputs
  add constraint ai_outputs_kind_check
  check (kind in ('conclusion', 'content', 'plan', 'usage', 'profile', 'quota', 'swot'));
