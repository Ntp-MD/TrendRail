# Database

Supabase Postgres is the source of truth for production data. Schema history lives as 46 append-only SQL files in `supabase/migrations/`, from `20261110000000_init.sql` through `20261206000000_daily_monitor_evidence_gaps.sql`.

## Migration rules and CLI workflow

- Never edit an applied migration file. `npm run preflight` checks `git diff` against `HEAD` and fails if any existing file under `supabase/migrations/` is modified. Always append a new timestamped `.sql` file.
- Use the pinned `supabase` devDependency with telemetry disabled (`DO_NOT_TRACK=1` in Bash or `$env:DO_NOT_TRACK=1` in PowerShell). Authenticate the CLI locally; never commit access tokens.
- Verify the target project ref before any write: run `npx supabase projects list`, inspect with `npx supabase db query --remote=<ref> --file=supabase/migrations/<file>.sql --read-only`, and apply with `--yes` only after owner confirmation.

## Workspace scoping and Open Access

- Core data tables scope rows by `workspace_id` with cascading foreign-key deletes on workspace removal (`20261123000000_workspace_delete_cascade.sql`).
- Under `OPEN_ACCESS=1`, `apps/web` disables multi-workspace UI while resolving `activeWorkspaceId()` and `writeScope()` (`apps/web/lib/workspaces/scoped.ts`) to the owner's active workspace looked up from `SUPABASE_USER_ID` via `getOpenWorkspace()`, reading and writing through the server-only `supabaseAdmin()` client.
- In optional auth mode, `workspaces` (max 3 owned, 2 shared), `workspace_roles` (`admin`, `editor`, `viewer`), `workspace_members`, `workspace_invites`, `account_invites`, and `workspace_shares` govern access through RLS helpers (`is_workspace_member`, `is_workspace_owner`, `has_workspace_permission`) and guard triggers (`provision_workspace`, `workspaces_guard`, `workspace_members_guard`, `workspace_invites_guard`).

## Core content and collector tables

- `profiles` — saved collection profiles (`name`, `keywords text[]`, `sources text[]`) unique per `(workspace_id, name)`.
- `items` — collected content and signal records scoped by `workspace_id` with generated `keyword_key`, `canonical_url`, `record_id`, and soft delete (`archived_at`, `deleted_at`). Unique indexes cover `(workspace_id, keyword, canonical_url)` and `(workspace_id, keyword_key, canonical_url)` so trashed URLs retain their slot. Effective `items_source_check` (`20261126090000_web_search_source.sql`) allows `youtube`, `gnews`, `web`, `tiktok`, `facebook`, `fbads`, `ttads`, `gdelt`, `google_trends`, `wikipedia`, and `manual`. RPC `archive_source_counts(p_workspace)` summarizes archived item counts by source.
- `keyword_stats` — per-`(workspace_id, keyword)` totals, `by_source` JSON counts, hot scores, `top_terms`, and suggestions.
- `source_status` — per-`(workspace_id, source)` last check status, counts, and errors; `source_status_source_check` mirrors `items` without `manual`.
- `jobs` — job queue for `fetch`, `refresh_views`, and `collect` (`queued`, `running`, `done`, `error`, `cancelled`), with lease tracking (`lease_owner`, `lease_until`, `attempts`) and `execution_target` supporting `hosted`, `server`, and `device` (`20261201152348_hosted_collection_jobs.sql`). Service-role only.
- `collector_records`, `collector_item_links`, and `collector_state` — canonical normalized collector storage, item lineage links, and connector cursors/counters.
- `source_connections`, `integration_settings`, and `integration_setup_requests` — workspace source readiness states and service-role-only encrypted credential storage (`key_ciphertext`, `key_hint`).

## Competitor tracking and daily monitor tables

- `competitors` (`20261127000000_multi_mode_brain.sql`) — confirmed competitor records scoped by `workspace_id`, indexed by `(workspace_id, created_at)` and `(workspace_id, id)`.
- `competitor_url_targets` and `competitor_url_observations` (`20261201000000_competitor_url_pilot.sql`) — opted-in competitor offer URLs and observed prices/evidence, extended by `competitor_url_daily_batches` (`20261201160000_competitor_url_daily_checks.sql`) and `prepare_competitor_url_daily_batch()` (`20261201230300_skip_archived_competitor_daily_batches.sql`) to select up to four non-archived daily offers.
- `daily_monitor_runs` and `claim_daily_monitor_batch()` (`20261203010000_daily_monitor_cron.sql`) — idempotent daily cron batch claims for active workspaces used by `/api/cron/daily-monitor/collect` and `/api/cron/daily-monitor/brief`.

## AI, briefs, Raily, and usage tables

- `ai_outputs` — legacy/shared AI cache keyed by `(workspace_id, kind, scope_key)` for `conclusion`, `content`, `plan`, `usage`, `profile`, `quota`, and `swot`.
- `analyses` and `analysis_revisions` (`20261121000000_analysis_workbench.sql`) — versioned analysis documents written atomically via `save_analysis_revision()` with optimistic concurrency and request-id idempotency.
- `market_brief_runs` and `market_candidate_decisions` (`20261129020000_market_brief_runs.sql`) — Get Started market check runs and candidate confirmation decisions.
- `rail_knowledge_documents`, `rail_knowledge_chunks`, `rail_memory`, `rail_index_outbox`, and `rail_usage_events` (`20261129000000_rail_knowledge.sql`) — lexical/trigram retrieval tables, outbox triggers (`rail_items_outbox()`), opt-in memory, usage events, and search RPCs (`rail_search_global_knowledge`, `rail_search_workspace_knowledge`, `rail_aggregate_workspace_records`).
- `workspace_brief_snapshots`, `workspace_todos`, `rail_conversations`, `rail_messages`, and `rail_write_idempotency` (`20261203000000_raily_model_a_foundation.sql`) — Lead Studio daily brief snapshots, workspace todo items, persisted Raily conversations, idempotent write action tracking, and `touch_workspace_activity(p_workspace)`.
- Usage and quota tracking: `ai_user_monthly_usage` (`reserve_ai_monthly_quota()`, `refund_ai_monthly_quota()`), `ai_workspace_bucket_usage` (`reserve_workspace_ai_quota()`, `refund_workspace_ai_quota()`), and `workspace_usage(p_workspace)` estimating footprint across workspace tables (service-role only).
- Storage bucket `thumbnails` is private; the web server reads and writes objects under `<user_id>/<filename>` using the service role.

## Dormant schema in repo

Migration history retains `worker_status` (legacy local worker heartbeats queried by `/api/health`), `live_items` and `live_source_status` views (public `anon` access revoked in `20261118000002_revoke_anon_live_views.sql`), `v_keyword_totals`, `v_workspace_keyword_totals`, and the paused customer device-agent schema (`agent_pairings`, `agent_devices`, `agent_access_tokens`, `agent_source_connections`, `agent_rate_limits`, and `agent_*` RPCs revoked from `public`/`anon`/`authenticated` in `20261120000006_agent_privileges.sql`).

## Operational safety

- Python unit tests force a local JSON adapter (`tests/python/test_core.py`) and Node tests use fixture data so automated checks never write to Supabase.
- Never write production data or credentials into repository fixtures or test scripts.
