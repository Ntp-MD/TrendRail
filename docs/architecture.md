# Architecture

Current working tree only. Code is the source of truth; this document describes how the parts fit together, not how they were intended to.

## System shape

TrendRail is one dashboard UI served by three deployment variants on Vercel, backed by Supabase, plus a local Python collector stack and two local workers. Collection is manual-only. There is no scheduler.

Workers execute jobs after a user starts them; they do not initiate monitoring. Source adapters in the repository are implementation paths, not guarantees of provider access or useful results. See the [roadmap](roadmap.md) for verified source status and product scope.

The pieces:

- `apps/web/` — Next.js 16 App Router UI, the only surface customers see.
- `apps/worker/` — Node worker for legacy `fetch` and `refresh_views` jobs.
- `backend/` — Python stdlib API, storage adapter, collector framework, the Python worker for `collect` jobs, and the customer device agent runtime.
- `packaging/` — Windows packaging artifacts for the customer device agent; build output is ignored.
- `legacy/` — the original static UI, still served by the Python API on localhost.
- `supabase/migrations/` — append-only schema history for Postgres, Auth, RLS, and Storage.
- `data/`, `sessions/` — ignored local runtime data, never committed.

## Web application

`apps/web/app/` holds routes. The real dashboard lives in `app/live/(shell)/` and is shared by prod and mockup: overview, items, ads, archive, ideas, sources, terms, plan, settings, trash, and share. Auth routes, `/retired`, `/privacy`, read-only `share/[token]`, and health/job/export API routes sit alongside it. `app/page.tsx` is the public landing dashboard for the default prod build; in mockup and live it redirects to `/live`.

`apps/web/proxy.ts` is the request gate. It selects the variant from `APP_VARIANT`, adds a request id to every response, and applies the rules for each deployment:

- prod verifies the Supabase session and requires the configured owner or active workspace membership; failures close to 503, 401, or 403. `/api/health` and `/api/share*` are exempt.
- mockup serves `/live/*` from fixtures with no login and no Supabase; write and export paths are blocked.
- live is retired by default: `LIVE_RETIRED=1` redirects everything except `/retired` and `/api/health`. Rollback mode is read-only and uses anon read views.

`apps/web/lib/` holds the layers behind the routes. `data/` reads and writes items, counts, jobs, sources, usage, and analysis; `supabase/` provides the server-only admin client and the SSR auth client; `workspaces/` resolves the active workspace, permissions, invites, and shares; `auth/` verifies identity and access; `ai/` wraps Gemini with fixture and rule-based fallbacks, persistence, and a daily quota. `variant.ts` is the single source of the writability rule: only prod may write.

`components/live/` holds shell and dashboard UI. The job overlay in `job-indicator.tsx` polls `/api/jobs/active` through `use-job-progress.ts` and shows percent and an ETA derived from progress samples. UI copy is Thai source text mapped to English through `lib/i18n.ts`; theme and language are client islands over server-rendered markup.

`lib/mock/fixtures.ts` is generated from a read-only prod snapshot by `scripts/generate_fixtures.mjs`. It is fixed data for mockup and offline tests. Do not hand-edit the generated section, and do not publish prod workspace data into it without approval.

## Collection pipeline

There are three manual collection paths, depending on where the job runs:

- **Inline on Vercel** — Search Now calls `lib/collect/run-fetch.ts` through Next `after()`. Standard-library sources such as `youtube` and `gnews` run in-process, write items, and patch job status. Playwright-based sources cannot run there and are re-queued for the local Node worker.
- **Local Python collector** — `backend/collectors/` is a target-driven framework. `registry.py` is the allowlist; only `gdelt_doc` and `gnews_search` are enabled, both dry-run by default. `quality.py` gates records, `store.py` performs workspace-aware upserts when `COLLECTOR_WRITE_ENABLED=1`, and `worker.py` claims `collect` jobs with lease, retry, and cancel.
- **Customer device** — when the flag is enabled and the user selects a named device, a single browser source and keyword become a device job. The paired agent claims it, runs the supervised collector locally, and uploads items through the completion transaction. Owner workers filter to server-target jobs, so they never touch it.

The Node worker (`apps/worker/src/index.ts`) handles the remaining job kinds. It polls Supabase `jobs`, heartbeats `worker_status`, claims the oldest `queued` job where `kind != collect`, and drives the local Python API at `LOCAL_API`. It never creates jobs or fetches on a timer.

The Python API (`backend/server.py` over `backend/api/server.py`) is the local collector endpoint and also serves the legacy UI. It requires a workspace scope from `SUPABASE_WORKSPACE_ID` or the `X-TrendRail-Workspace` header and fails closed without one. `backend/db.py` is a urllib PostgREST adapter that maps JSON-file shapes onto tables, threads workspace scope through a `ContextVar`, and controls Supabase strictness with `SUPABASE_STRICT`. `backend/playwright_login.py` performs one-time headed logins for TikTok and Facebook when those collectors are explicitly enabled; sessions live in `sessions/`.

## Customer device agent

The customer device agent is a separate Windows runtime for browser searches that must run on the customer's own computer. It is off by default: every machine route checks prod plus `DEVICE_AGENT_ENABLED=1`, and the web UI only offers device execution when that path is enabled.

The runtime lives in `backend/device_agent/`. `config.py` loads the server origin and refuses inherited server credentials (Supabase, Browserless, Gemini, database URLs). `state.py` keeps the durable device credential encrypted with Windows DPAPI under `%LOCALAPPDATA%/TrendRailAgent` and never falls back to plaintext. `pairing.py` runs the device-code exchange, `client.py` is a bounded stdlib HTTP client for the versioned machine API, and `runner.py` is the state machine: heartbeat thread, claim polling with backoff, one supervised collection attempt at a time, lease renewal with a monotonic safety margin, cancellation, and idempotent completion upload. `supervisor.py` owns the collection subprocess and terminates the whole process tree on deadline, cancel, crash, or exit. `collectors.py` maps TikTok, Facebook Ads, and TikTok Ads records from an injected page, and `browser.py` creates an isolated local Chromium profile per pairing and source with no remote CDP endpoint. `ui.py`, `app.py`, and `__main__.py` provide the local controls and CLI. Protocol limits, enums, endpoints, and per-source URL rules come from `backend/device_agent/protocol.json` and are shared with the web app.

The machine API lives under `apps/web/app/api/agent/v1/`. Pairing start, polling-secret exchange, and credential exchange are the only unauthenticated entry points; they are rate limited in Postgres and never put secrets in URLs. The other routes require an opaque access token. The proxy exempts exactly those routes and rejects them in mockup and retired live before any Supabase client is created. `lib/agent/` holds the pure handlers, the Supabase-backed store, completion validation, and the source-readiness vocabulary. The Settings device manager is a server component that receives data only and submits to the server actions in `app/live/(shell)/settings/device-actions.ts`, which rebuild the verified session and re-check the device before pausing or revoking; the reads live in `lib/agent/device-store.ts`. Only the service role reaches `agent_*` tables and functions; RLS is enabled with no anon/authenticated grants or policies.

Device work uses the existing `jobs` table with `execution_target = 'device'`, a `device_id`, a `requested_by` user, an `attempt_id` per claim, and lease fields. The owner Node and Python workers filter to `execution_target = 'server'`, so they never claim, recover, or overwrite device jobs. Claim, renewal, cancellation acknowledgement, and completion are fenced by device, requester, workspace, attempt, running status, and an unexpired lease. On each claim the agent first recovers its own expired attempts: a requested cancellation becomes `cancelled`, an attempt at the automatic limit becomes a terminal error, and anything else returns to the queue for the next attempt. When the agent observes a cancellation it stops the attempt and acknowledges it, which is the only path that turns a running device job into `cancelled`. Completion runs in one Postgres transaction that derives the source from the stored job, validates the item URLs against the shared per-source prefixes, inserts with the existing workspace conflict key, stores a receipt keyed by payload digest, and marks the job terminal; a replay with the same receipt and digest returns the stored receipt without writing.

Device presence is separate from job status. Heartbeats from the paired runtime update `agent_devices.last_seen_at`; the UI shows a device offline after 60 seconds without its own heartbeat and never treats the owner worker heartbeat as device presence. Per-device source readiness is stored in `agent_source_connections`, not in the workspace-wide `source_connections` table.

## Data and tenancy

Supabase is the source of truth. Core tables are items, profiles, keyword_stats, source_status, connections and integration setup, jobs, worker_status, collector records and state, workspace tables and shares, AI outputs, and the device-agent tables. RLS scopes member reads to the active workspace and gates writes by permission. Jobs, worker status, account invites, shares, device-agent tables, integration setup storage, and the usage RPC are service-role only. The retired live variant uses disabled anon views. The full schema is in `docs/db.md`; every migration through `20261120000007_agent_recovery.sql` is applied to the configured production project.

Workspace scope is enforced in three places: the `ContextVar` in Python, the `X-TrendRail-Workspace` header between workers and the API, and the workspace helpers plus RLS in Next. Every data read adds the active workspace id. Every write checks permission. Limits are three owned and two shared workspaces, mirrored in SQL triggers and web helpers.

## Request and job flow

A prod page request goes through the proxy gate, resolves workspace context from cookies and membership, then reads through the service-role admin client. Writes go through server actions that re-check permission and workspace scope. Mockup resolves the same components with fixture data and never opens a database client.

A job starts in the UI or Settings. The worker claims it, sets a lease, heartbeats, and reports progress. The web poller tracks that id, updates the overlay, and shows a completion toast when the job reaches a terminal state. Cancellation is a request flag checked by the worker; it is limited to collect jobs that are still active.

## Deployment topology

Three Vercel projects share the repository and the same UI: prod carries data and writes, mockup carries fixtures, and live is retired with a health endpoint kept green. There is no `vercel.json`; Vercel settings live in the dashboard. CI runs lint, format, tests, typechecks, and build but has no deploy step.

Local development runs two Next processes at the same time: `npm run dev:mockup` serves the fixture-only dashboard on port 3000, and `npm run dev:prod -- 3001` serves the prod-backed app on port 3001. An internal `/` → `/live` rewrite gives each port a clean root entry; there is no `/mock` proxy or path-based variant. The Python API is separate on port 8000. Both workers run on the owner's machine; health monitoring treats an offline worker as a warning, not a failure.

## Boundaries

- Keep the service-role and Gemini keys server-only; never expose them through `NEXT_PUBLIC_`, browser code, or committed env files.
- Never merge variants. Prod alone is writable; mockup never calls Supabase; live stays retired except for `/api/health`.
- Fail closed on missing identity, membership, or workspace context.
- Keep fixture data fixed and isolated from prod.
- Append migrations; never edit an applied one.
- Do not add schedulers, new sources, dependencies, auth changes, or public exposure without owner approval.
- Browser checks run as a separate headless Playwright process in a temporary location; never attach to the owner's browser.

## Related documents

- `docs/db.md` — schema, RLS, and workspace scope.
- `docs/deploy.md` — variants, environment variables, workers, health, and CI.
- `docs/design.md` — visual tokens and design reference.
- `docs/product-brief.md` — intended customer outcomes and evidence rules.
- `docs/roadmap.md` — current capability, product delivery order, backlog, and release gates.
- `docs/patch-notes.md` — user-facing release notes.
- `packaging/README.md` — device-agent build, installer, signing, and verification status.
