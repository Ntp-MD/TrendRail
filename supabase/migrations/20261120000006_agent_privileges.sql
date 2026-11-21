-- Device-agent privileges. Append-only correction.
--
-- Supabase's public-schema default privileges grant EXECUTE on new functions and ALL on new
-- tables to the anon and authenticated roles. The earlier `revoke ... from public` in the
-- agent migrations therefore removed only the PUBLIC pseudo-role and left both API roles with
-- explicit grants. Those grants are invisible to RLS because the agent tables have no policy,
-- but they still let an API-key holder reach SECURITY DEFINER functions directly. Revoke the
-- explicit grants so only the service role can read, write, or execute anything agent-related.

revoke all on table public.agent_pairings from anon, authenticated;
revoke all on table public.agent_devices from anon, authenticated;
revoke all on table public.agent_access_tokens from anon, authenticated;
revoke all on table public.agent_source_connections from anon, authenticated;
revoke all on table public.agent_rate_limits from anon, authenticated;

revoke execute on function public.agent_approve_pairing(text, uuid, uuid, uuid, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_consume_pairing(text, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_issue_credential(uuid, text, timestamptz, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_issue_token(uuid, text, timestamptz, timestamptz, integer)
  from anon, authenticated;
revoke execute on function public.agent_heartbeat(uuid, timestamptz, text, jsonb)
  from anon, authenticated;
revoke execute on function public.agent_set_source_state(uuid, text, text, text, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_set_device_paused(uuid, boolean, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_revoke_device(uuid, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz, bigint)
  from anon, authenticated;
revoke execute on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz)
  from anon, authenticated;
revoke execute on function public.agent_rate_limit(text, timestamptz, integer, integer)
  from anon, authenticated;

-- Keep the intended grants explicit for the service role, so a later blanket revoke cannot
-- silently take away the server's own access.
grant execute on function public.agent_approve_pairing(text, uuid, uuid, uuid, timestamptz)
  to service_role;
grant execute on function public.agent_consume_pairing(text, timestamptz) to service_role;
grant execute on function public.agent_issue_credential(uuid, text, timestamptz, timestamptz)
  to service_role;
grant execute on function public.agent_issue_token(uuid, text, timestamptz, timestamptz, integer)
  to service_role;
grant execute on function public.agent_heartbeat(uuid, timestamptz, text, jsonb) to service_role;
grant execute on function public.agent_set_source_state(uuid, text, text, text, timestamptz)
  to service_role;
grant execute on function public.agent_set_device_paused(uuid, boolean, timestamptz) to service_role;
grant execute on function public.agent_revoke_device(uuid, timestamptz) to service_role;
grant execute on function public.agent_claim_job(uuid, uuid, uuid, text, timestamptz, bigint)
  to service_role;
grant execute on function public.agent_complete_job(bigint, uuid, text, text, text, jsonb, timestamptz)
  to service_role;
grant execute on function public.agent_rate_limit(text, timestamptz, integer, integer)
  to service_role;
