# DB

Supabase Postgres is the source of truth. Schema lives in append-only `supabase/migrations/`. This
document describes the current tree. Where migration headers disagree with deployed state, the live
database wins.

## Migration state

Schema history is append-only in `supabase/migrations/`. The configured production project
has every migration through `20261120000007_agent_recovery.sql` applied (verified 2026-11-21);
the three older migration headers that say `DRAFT` are cosmetic and their changes are live.
Append a new migration. Never edit an applied one.

## Applying migrations

The Supabase CLI is pinned as a devDependency, so every machine uses the same version. Authenticate
the CLI on your own machine; no access token belongs in this repository. Set `DO_NOT_TRACK=1` before
CLI commands (`$env:DO_NOT_TRACK=1` in PowerShell) to disable telemetry; this also avoids
write-permission failures in sandboxed environments.

- `npx supabase projects list` — find the project ref and confirm the target project.
- `npx supabase db query --remote=<ref> --file=supabase/migrations/<file>.sql --read-only` — inspect
  a migration's target before writing.
- `npx supabase db query --remote=<ref> --file=supabase/migrations/<file>.sql --yes` — apply one
  migration to that project.
- `supabase/.temp/` is gitignored. Migration files themselves are committed.

Check the project ref against the `SUPABASE_URL` host in your local env before applying. Migrations
from 2026-11-18 add `source_connections` and its `setup_kind` check; 2026-11-19 adds worker
heartbeat rows and integration setup storage; 2026-11-20 adds the customer device agent tables,
functions, and job targeting columns described below; 2026-11-21 adds the analysis workbench tables
described below.

## Core tables

**`profiles`** — `id`, `user_id`, `name`, `keywords text[]`, `sources text[]`, `created_at`,
`updated_at`. Unique on `(workspace_id, name)` when workspaces are applied, else `(user_id, name)`.
`touch_updated_at()` keeps `updated_at` current.

**`items`** — `id`, `user_id`, `keyword`, `source`, `url`, `canonical_url`, `title`, `body`,
`author`, `channel_url`, `score`, `metric`, `views`, `published`, `asset_path`, `created_label`,
`archived_at`, `deleted_at`, `created_at`, `updated_at`. Adds `keyword_key` (generated), `record_id`
(lineage), and `workspace_id` when those migrations are applied. Soft delete: `archived_at` means
archive, `deleted_at` means trash with 7-day retention in code. Unique on
`(workspace_id, keyword, canonical_url)` plus a global unique index on
`(workspace_id, keyword_key, canonical_url)`, so trashed rows hold their slot. Indexes cover partial
feed, source, published, archive and trash, plus GIN `items_title_trgm` and `items_keyword_key_idx`.

Effective source CHECK: `youtube, gnews, tiktok, facebook, fbads, ttads, manual, gdelt`. Metric
CHECK: `views, plays, likes`.

**`keyword_stats`** — primary key `(workspace_id, keyword)`, or `(user_id, keyword)` in legacy mode.
Holds `total`, `by_source jsonb`, `hot`, `top_terms jsonb`, `suggestions jsonb`, `computed_at`.
Recomputed after each fetch.

**`source_status`** — primary key `(workspace_id, source)`, or `(user_id, source)` in legacy mode.
Holds `checked_at`, `ok`, `count`, `error`. Effective source CHECK omits `manual` and includes
`gdelt`.

**`jobs`** — `id bigserial`, `user_id`, `workspace_id`, `kind`, `status`, `payload jsonb`,
`progress`, `total`, `error`, `cancel_requested`, `created_at`, `started_at`, `finished_at`, plus
`lease_owner`, `lease_until`, `attempts`, `schedule_key`. Device work adds `execution_target`
(`server` default, `device`), `device_id`, `requested_by`, `attempt_id`, `error_reason`, and
`completion_receipt jsonb`. Kinds are `fetch` (default), `refresh_views`, `collect`. Statuses run
`queued`, `running`, `done`, `error`, `cancelled`. Index `jobs_status_created_idx`, a queued-device
index, and a partial unique index that allows at most one running attempt per device. Service-role
only.

**`worker_status`** — one heartbeat row per worker: `id=1` is `node`, `id=2` is `python`, each with
`last_seen` and `note`. `/api/health` reports both. Service-role only.

## Collector tables

**`collector_records`** — canonical collector rows. `id`, `user_id`, `workspace_id`, `source`,
`connector_id`, `source_item_id`, `record_kind` (`content` or `signal`), `content_type`, `url`,
`canonical_url`, `title`, `text_excerpt`, `author_id`, `author_display`, `language`, `market`,
`published_at`, `observed_at`, `engagement jsonb`, `numeric_signal`, `signal_unit`,
`keywords_matched text[]`, `raw_source_ref jsonb`, `quality_score`, `quality_flags text[]`,
`quality_rules_version`, `is_deleted`, `deleted_at`, `created_at`, `updated_at`. Unique on
`(workspace_id, source, source_item_id)`. Indexes on `(workspace_id, source, observed_at desc)` and
`canonical_url`.

**`collector_item_links`** — `record_id` and `item_id` as cascading FKs, plus `user_id`,
`workspace_id`, `keyword`, `connector_id`, `first_seen_at`. Unique on `(record_id, item_id)`; the
first keyword wins.

**`collector_state`** — primary key `(workspace_id, connector_id, scope_key)`. Holds `cursor jsonb`,
`cache_validators jsonb`, `last_run_at`, `last_status`, `last_error`, `counters jsonb`,
`next_due_at`, `updated_at`.

**`source_connections`** — `id uuid`, `workspace_id`, `source_id`, `status` (`connected`,
`needs_setup`, `disconnected`), `setup_kind`, `connected_at`, `updated_at`; unique on
`(workspace_id, source_id)`. Workspace members can select through RLS; the Integrations page writes
it through server actions. Device-scoped readiness lives separately in `agent_source_connections`.

**`integration_settings`** and **`integration_setup_requests`** — workspace-scoped,
service-role-only integration setup storage. `integration_settings` keeps `enabled`, encrypted
`key_ciphertext` (only `key_hint` reaches the browser) and `updated_at` per
`(workspace_id, source_id)`. `integration_setup_requests` records `source_id`, `user_id`, `action`,
`status`, `result_message`, `worker_pid` and timestamps; the browser-login worker polls it.

## Workspaces and access

**`workspaces`** — `id`, `name` (1–80 chars), unique `slug`, `owner_id` as a restricting FK,
`settings jsonb`, `created_at`, `updated_at`, `deleted_at`. Archiving frees the owner slot. Owner
cap 3, shared cap 2.

**`workspace_roles`** — `id`, `workspace_id`, `name` (1–32 chars), `permissions text[]`,
`is_system`, `created_at`, unique on `(workspace_id, name)`. Delegable permissions are `items.view`,
`items.manage`, `collect.run`, `sources.manage`, `exports.run`, `members.manage`, `sharing.manage`.
Owner-only permissions (`roles.manage`, `workspace.settings`, `workspace.delete`,
`workspace.transfer`) are web-only and never stored here.

**`workspace_members`** — primary key `(workspace_id, user_id)`, with `role_id`, `is_owner`,
`status` (`active` or `removed`), `invited_by`, `joined_at`. The owner has `role_id=null`. One owner
per workspace; identity and ownership are immutable.

**`workspace_invites`** — hashed token, optional email lock, `role_id`, `expires_at`, `used_at`,
`revoked_at`, `created_by`. Owner-only RLS.

**`account_invites`** — hashed token, nullable `email`, `claimed_by`, `claimed_at`, `expires_at`,
`used_at`, `revoked_at`. Service-role only.

**`workspace_shares`** — hashed token, `workspace_id`, `keyword_scope text[]`, `expires_at`,
`allow_downloads`, `revoked_at`, `last_viewed_at`, `view_count`. Expiry options are 3, 7, 15, and 30
days. Service-role only.

Triggers enforce limits and invariants. `provision_workspace()` seeds system roles `admin` (all 7
delegable permissions), `editor` (5), and `viewer` (`items.view`), plus the owner membership.
`workspaces_guard`, `workspace_members_guard`, and `workspace_invites_guard` reject owner transfer,
owner removal, role mismatch, and cap breaches using error codes `workspace_limit_owned` and
`workspace_limit_shared`. Permission helpers are `is_workspace_member(uuid)`,
`is_workspace_owner(uuid)`, and `has_workspace_permission(uuid,text)`, all `security definer` and
`stable`.

## Views, functions, storage

- `live_items` is a read-only projection of `items` where `deleted_at is null`, with no `user_id` or
  `workspace_id`. `live_source_status` exposes `source`, `checked_at`, `ok`, `count`, `error`. Both
  views were originally granted to `anon`; `20261118000002_revoke_anon_live_views.sql` revoked that
  public read path because it exposed every workspace. The live variant is retired; re-enabling
  `LIVE_READ_ANON` requires re-granting select.
- `v_keyword_totals` and `v_workspace_keyword_totals` are aggregates with `security_invoker=true`,
  so RLS still applies. The workspace view is granted to `authenticated`.
- `workspace_usage(uuid)` is a plpgsql `stable security definer` function that estimates the
  workspace share of table sizes across 9 tables. It is revoked from `public` and granted to
  `service_role` only.
- Storage bucket `thumbnails` is private. Policy `own thumbnails` restricts authenticated users to
  folder `<auth.uid()>`; the app uploads and reads via service role under `<user_id>/<filename>`.

## RLS model

- Member reads use `is_workspace_member(workspace_id)` on data tables.
- Write permissions are split: `items.manage` covers items and collector records/links;
  `sources.manage` covers profiles, keyword_stats, source_status, and collector_state.
- Workspace management writes are owner-only: workspaces, roles, members, invites.
- `ai_outputs` grants members `select` through `ai_outputs_ws_read`; all writes use service role.
- `jobs`, `worker_status`, `account_invites`, `workspace_shares`, and the `workspace_usage` RPC are
  service-role only.
- No anon read path remains: the live views were revoked from `anon` and the live variant is
  retired.
- Workspaces are mandatory. `WORKSPACES_ENABLED=0` is unsupported and untested; the old owner-only
  `own ...` policies are retained in migrations but are not a supported mode.

## How the app reaches the DB

- `backend/db.py` is a stdlib `urllib` PostgREST adapter. It upserts in chunks with
  `resolution=merge-duplicates` and selects paged at 1000. `set_workspace_id()` sets a `ContextVar`;
  `workspace_filter()` appends `workspace_id=eq.<id>`; `scope_conflict()` re-keys conflict targets
  for workspace scope. `SUPABASE_STRICT=1` re-raises errors; `0` falls back to `data/*.json`.
  `created_label_supported()` probes the column and strips it from writes when absent. Thumbnails go
  through `/storage/v1/object/thumbnails/<user_id>/<filename>`.
- `backend/api/server.py` sets the workspace scope from the `X-TrendRail-Workspace` header on every
  request before dispatch.
- `apps/web/lib/supabase/server.ts` provides a cached `supabaseAdmin()` using the service role for
  prod, or the anon key when `APP_VARIANT=live && LIVE_READ_ANON=1`.
- `apps/web/lib/supabase/ssr.ts` uses the anon key plus cookies for user auth sessions.
- `apps/web/lib/data/read-tables.ts` selects `items` and `source_status` versus `live_items` and
  `live_source_status`.
- `apps/web/lib/workspaces/` holds `activeWorkspaceId()`, `requireWorkspacePermission()`, and
  `writeScope()` in `scoped.ts`, the `trendrail-workspace` cookie in `selection.ts`, and limits and
  role catalog in `limits.ts` and `permissions.ts`. All data reads add
  `.eq('workspace_id', activeWorkspaceId())`.

## Collector writes

`backend/collectors/store.py` gates all writes on `COLLECTOR_WRITE_ENABLED=1` and `db.configured()`.
It upserts `collector_records`, `items`, `collector_item_links`, `collector_state`, and
`source_status`, then patches item score/metric and `record_id`. Conflict keys are
`user_id,source,source_item_id` for records (workspace-scoped), `user_id,keyword_key,canonical_url`
for items with `ignore-duplicates`, and `record_id,item_id` for links. Keywords union; existing
items refresh only score and metric; trashed URLs are never relinked. `job_cancel_check()` polls
`cancel_requested` at most every 2 seconds; `job_progress()` writes progress and total best-effort.
`dry_run.run()` appends JSONL evidence to `data/reports/` regardless of writes.

## Jobs and workers

`createFetchJob`, `createRefreshJob`, and `createCollectJob` live in `apps/web/lib/data/jobs.ts`.
`backend/collectors/job.py` validates collect payloads: only `mode='manual'`, keyword at most 120
characters, `max_records` from 1 to 100, quality rules version matching `QUALITY_RULES_VERSION`, and
`dry_run` required when writes are disabled. `apps/web/lib/job-feedback.ts` defines terminal
statuses. Queued and running jobs can be cancelled; a cancelled device attempt becomes terminal only
after the agent acknowledges it stopped.

The Node worker (`apps/worker/src/index.ts`) claims `kind != collect`; the Python worker
(`backend/collectors/worker.py`) claims `kind = collect`. Both filter to
`execution_target = 'server'`, so device jobs are never claimed or recovered by them. Both recover
expired leases, increment attempts on claim, honor `cancel_requested`, retry to `queued` until
`WORKER_MAX_ATTEMPTS=3`, then mark `error`. No scheduler creates jobs; `schedule_key` is unused for
manual work.

## Customer device tables

These tables back the optional customer device agent. Every one has RLS enabled with no
anon/authenticated grants or policies; all access goes through the verified machine routes with the
service role. Supabase's public-schema default privileges grant new tables and functions to `anon`
and `authenticated` automatically, so `20261120000006_agent_privileges.sql` revokes those explicit
grants from every agent table and function; `agent_*` objects are reachable only by `service_role`.

**`agent_pairings`** — `id`, `code_hash`, `polling_secret_hash`, `device_label`, `created_at`,
`expires_at`, `approved_at`, `consumed_at`, `exchanged_at`, plus the approved `user_id`,
`workspace_id`, `device_id`. Unique on `code_hash` and on the polling-secret hash. Approval and
exchange are conditional statements, so a replayed or expired code changes nothing.

**`agent_devices`** — `id uuid`, `user_id`, `workspace_id`, `label`, `app_version`,
`credential_hash`, `credential_expires_at`, `created_at`, `revoked_at`, `last_seen_at`, `paused`,
`capabilities jsonb`, `payload jsonb`. One row per paired installation; pause and presence live
here, not on jobs.

**`agent_access_tokens`** — `device_id` FK, `token_hash` unique, `created_at`, `expires_at`,
`revoked_at`. Tokens are short-lived and hashed; the per-device cap revokes only the oldest live
tokens, so an overlapping exchange keeps the current token valid.

**`agent_source_connections`** — primary key `(device_id, source)`, with `state` (`ready`,
`login_required`, `challenge`, `unsupported`, `unknown`), `reason_code`, `verified_at`,
`updated_at`. Device-scoped readiness; the workspace-wide `source_connections` rows stay untouched.

**`agent_rate_limits`** — `key`, `count`, `reset_at`, `updated_at`. Durable fixed-window counters
for the unauthenticated machine entry points, using a transaction-level advisory lock.

Privileged functions are `agent_approve_pairing`, `agent_consume_pairing`, `agent_issue_credential`,
`agent_issue_token`, `agent_heartbeat`, `agent_set_source_state`, `agent_set_device_paused`,
`agent_revoke_device`, `agent_claim_job`, `agent_recover_expired`, `agent_cancel_ack`,
`agent_complete_job`, and `agent_rate_limit`. All are `security definer` with
`search_path = public, pg_temp`, revoked from `public`, and executable only by `service_role`;
`20261120000006_agent_privileges.sql` additionally revokes the Supabase default
`anon`/`authenticated` grants. `agent_claim_job` fences device, requester, workspace, queued status,
and the named job id. `agent_recover_expired` returns only this device's expired running attempts to
the queue, cancellation, or a terminal attempt error. `agent_cancel_ack` terminalizes the running
attempt after the agent confirms it stopped. `agent_complete_job` locks the job, derives the source
from the stored payload, validates item URLs per source, inserts with the existing workspace
conflict key, stores a digest receipt, and returns a replay without writing.

## AI outputs

`ai_outputs` keys on `(workspace_id, kind, scope_key)`. Kinds are `conclusion`, `content`, `plan`,
`usage`, `profile`, `quota`, `swot`.

- `conclusion` — `kw:<key>|days:<n>|<YYYY-MM-DD>`
- `content` — `item:<id>|style:<style>|format:<format>`
- `plan` — `plan:<id>|step:<step>`
- `usage` — `YYYY-MM-DD`, payload `{count: n}`
- `profile` and `quota` — `default`
- `swot` — conclusion-style fingerprint requiring `|days:` and a trailing date

`AI_QUOTA_LIMIT` in `apps/web/lib/ai/quota.ts` is 20 LLM calls per workspace per day, shared across
the remaining legacy AI outputs. The daily `usage` row counts them. `workspace_usage()` supplies the
byte-footprint display with `maxBytes` from the `quota` row. Mockup reads fixtures and never touches
this table.

## Legacy analysis records

`20261121000000_analysis_workbench.sql` adds `analyses` and `analysis_revisions`. Both are workspace
scoped, have RLS enabled with member `select` policies, and are written only by the service role.
`analyses` holds the creator, origin (`manual` or `file_import`), current revision and timestamps;
`analysis_revisions` holds the bounded JSON document, revision number, optional import request ID
and creator, keyed by `(workspace_id, analysis_id, revision)`. A partial unique index on
`(workspace_id, request_id)` makes a retried import safe.

`save_analysis_revision(workspace, analysis, expected_revision, document, request_id, user)` is the
only write path for revisions. It returns the stored revision for a replayed request ID, locks the
analysis row, returns a conflict when the expected revision is stale, and otherwise appends the
revision and advances the current revision in one transaction. It is `security definer`, uses
`search_path = public, pg_temp`, is revoked from `public`, `anon` and `authenticated`, and is
executable only by `service_role`. Authorized downloads read saved revisions through `apps/web/lib/data/analysis-store.ts`. Raily
workspace context can list saved analyses and their update times. Those reads resolve the active
workspace and use fixtures in mockup.

## Operational rules

- Never write to Supabase from tests or fixture generation; tests force the JSON adapter in
  `tests/python/test_core.py`.
- Keep the service-role key server/worker-only.
- Do not delete user data in `data/`, `sessions/`, or Supabase without explicit confirmation.
- New columns, tables, RLS changes, or source lists need owner approval before a migration is
  written.
