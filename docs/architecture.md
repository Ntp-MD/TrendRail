# Architecture

## System shape

TrendRail serves the production and fixture dashboard on Vercel and stores workspace data in
Supabase. Production supports user-started collection and scheduled checks for individual opted-in
competitor prices. Source availability depends on provider access and evidence quality.

The pieces:

- `apps/web/` — Next.js 16 App Router UI, the only surface customers see.
- `apps/worker/` — Node worker for legacy `fetch` and `refresh_views` jobs.
- `backend/` — Python stdlib API, storage adapter, collector framework, the Python worker for
  `collect` jobs, and the customer device agent runtime.
- `packaging/` — Windows packaging artifacts for the customer device agent; build output is ignored.
- `legacy/` — the original static UI, still served by the Python API on localhost.
- `supabase/migrations/` — append-only schema history for Postgres, Auth, RLS, and Storage.
- `data/`, `sessions/` — ignored local runtime data, never committed.

## Web application

`apps/web/app/` holds routes. The real dashboard lives in `app/live/(shell)/` and is shared by prod
and mockup: overview, items, ads, archive, ideas, sources, terms, plan, settings, trash, and share.
Auth routes, `/retired`, `/privacy`, read-only `share/[token]`, and health/job/export API routes sit
alongside it. `app/page.tsx` is the public landing dashboard for the default prod build; in mockup
and the retired live code path it redirects to `/live`.

`apps/web/proxy.ts` is the request gate. It selects the variant from `APP_VARIANT`, adds a request
id to every response, and applies the rules for each deployment:

- prod verifies the Supabase session and requires the configured owner or active workspace
  membership; failures close to 503, 401, or 403. `/api/health` and `/api/share*` are exempt.
- mockup serves `/live/*` from fixtures with no login and no Supabase; write and export paths are
  blocked.
- live is no longer deployed. The retained code path is retired by default: `LIVE_RETIRED=1`
  redirects everything except `/retired` and `/api/health`. Rollback mode is read-only and
  uses anon read views.

`apps/web/lib/` holds the layers behind the routes. `data/` reads and writes items, counts, jobs,
sources, usage, and analysis; `supabase/` provides the server-only admin client and the SSR auth
client; `workspaces/` resolves the active workspace, permissions, invites, and shares; `auth/`
verifies identity and access; `ai/` wraps Gemini with fixture and rule-based fallbacks, persistence,
and a daily quota. `variant.ts` is the single source of the writability rule: only prod may write.

`components/live/` holds shell and dashboard UI. The job overlay in `job-indicator.tsx` polls
`/api/jobs/active` through `use-job-progress.ts` and shows percent and an ETA derived from progress
samples. UI copy is Thai source text mapped to English through `lib/i18n.ts`; theme and language are
client islands over server-rendered markup.

`lib/mock/fixtures.ts` is generated from a read-only prod snapshot by
`scripts/generate_fixtures.mjs`. It is fixed data for mockup and offline tests. Do not hand-edit the
generated section, and do not publish prod workspace data into it without approval.

## Collection pipeline

- **Search Now on Vercel.** Next `after()` starts `lib/collect/run-fetch.ts`. The runner claims its
  own `execution_target=hosted` job, writes scoped items, and records completion in Supabase.
- **View refresh on Vercel.** The Items action reads public YouTube watch pages for eligible items
  in the active workspace and preserves saved counts when the source is unavailable.
- **Daily price checks.** Vercel invokes the Overview checker once per Bangkok day. Supabase
  persists the batch and idempotency keys. See [daily competitor price checks](deploy.md#daily-competitor-price-checks).
- **Historical collection.** The Node and Python workers remain in the repo for historical jobs.
  They claim `execution_target=server` work only and are retired from normal production operation.

The Python API (`backend/server.py` over `backend/api/server.py`) is the local collector endpoint
and also serves the legacy UI. It requires a workspace scope from `SUPABASE_WORKSPACE_ID` or the
`X-TrendRail-Workspace` header and fails closed without one. `backend/db.py` is a urllib PostgREST
adapter that maps JSON-file shapes onto tables, threads workspace scope through a `ContextVar`, and
controls Supabase strictness with `SUPABASE_STRICT`. `backend/playwright_login.py` performs one-time
headed logins for TikTok and Facebook when those collectors are explicitly enabled; sessions live in
`sessions/`.

## Customer device agent

Customer-device collection is disabled in production. The Windows runtime uses the
[machine API protocol](../backend/device_agent/protocol.json). Owner workers claim only server jobs.
See [deployment and reactivation](deploy.md#customer-device-agent) and
[device tables](db.md#customer-device-tables) for operational details.

## Data and tenancy

Supabase is the source of truth. Core tables are items, profiles, keyword_stats, source_status,
connections and integration setup, jobs, worker_status, collector records and state, workspace
tables and shares, AI outputs, and the device-agent tables. RLS scopes member reads to the active
workspace and gates writes by permission. Jobs, worker status, account invites, shares, device-agent
tables, integration setup storage, and the usage RPC are service-role only. The retired live variant
uses disabled anon views. The full schema is in `docs/db.md`; every migration through
`20261120000007_agent_recovery.sql` is applied to the configured production project.

Workspace scope is enforced in three places: the `ContextVar` in Python, the `X-TrendRail-Workspace`
header between workers and the API, and the workspace helpers plus RLS in Next. Every data read adds
the active workspace id. Every write checks permission. Limits are three owned and two shared
workspaces, mirrored in SQL triggers and web helpers.

## Request and job flow

A prod page request goes through the proxy gate, resolves workspace context from cookies and
membership, then reads through the service-role admin client. Writes go through server actions that
re-check permission and workspace scope. Mockup resolves the same components with fixture data and
never opens a database client.

A hosted search starts in the UI. Vercel claims the job, sets a lease, and reports progress. The web
poller tracks the job and displays a completion toast. The hosted runner checks cancellation before
source reads and before merging results.

## Deployment topology

The production and Mockup Vercel projects share a repository. Production is workspace-backed and
Mockup uses fixtures. The retired live variant remains in the code. Function and Cron configuration
lives in `apps/web/vercel.json`. Git pushes trigger deployment.

Local development runs two Next processes at the same time: `npm run dev:mockup` serves the
fixture-only dashboard on port 3000, and `npm run dev:prod -- 3001` serves the prod-backed app on
port 3001. An internal `/` → `/live` rewrite gives each port a clean root entry; there is no `/mock`
proxy or path-based variant. The Python API is separate on port 8000. Both workers run on the
owner's machine; health monitoring treats an offline worker as a warning, not a failure.

## Boundaries

- Keep the service-role and Gemini keys server-only; never expose them through `NEXT_PUBLIC_`,
  browser code, or committed env files.
- Never merge variants. Prod alone is writable; mockup never calls Supabase; live stays retired
  except for `/api/health`.
- Fail closed on missing identity, membership, or workspace context.
- Keep fixture data fixed and isolated from prod.
- Append migrations; never edit an applied one.
- Do not add schedulers, new sources, dependencies, auth changes, or public exposure without owner
  approval.
- Browser checks run as a separate headless Playwright process in a temporary location; never attach
  to the owner's browser.

## Raily chat

Business analysis, content ideas and weekly content plans are available through Raily on Overview.
Raily uses the verified Business Persona to tailor drafts and the Live Brief to cite available
evidence. Existing analysis records and their authorized download endpoints are described under
[legacy analysis records](db.md#legacy-analysis-records).

## Market intelligence

The Overview can turn the saved business profile into a user-started market brief. The owner
describes products, customers, goals, market and competitors once in Settings. The profile stays in
the existing `ai_outputs` profile row; no new profile table is needed.

A pure planner in `apps/web/lib/analysis/market-plan.ts` builds at most four public questions:
discovery, market direction, and up to two confirmed competitors. Goals affect only the comparison
scope key and local ranking; they never enter an outbound query. `web` is used when enabled, while
`gnews` is used only when the market names Thailand. Disabled providers and an unknown market become
visible coverage gaps rather than silent omissions.

A pure executor in `apps/web/lib/analysis/market-run.ts` runs the plan with a hard budget of six
external calls and two calls per question. Identical queries are reused, and recent workspace
evidence is reused only when it came from the same normalized query. Tracking parameters are removed
for matching, and product-size parameters are preserved. Findings carry the source link, publication
or observation date, the question decision, a goal-match marker, and a limitation when the
publication date is unknown. A source adapter error is a failed check, never an empty result.

The Overview server action in `apps/web/lib/analysis/check-market.ts` requires `collect.run` and
claims one row in `market_brief_runs` with the client idempotency key before any provider call. A
finished run replays its stored result; a concurrent claim reports busy. A partial unique index
allows one active run per workspace and scope, and a running row older than ten minutes is failed so
an abandoned tab cannot block the scope forever. A failed or partial check is stored as failed and
never becomes the latest successful baseline. A persistence failure is retried once and surfaced as
a save failure instead of silently losing the findings. The migration
`20261129020000_market_brief_runs.sql` adds the run table and the candidate-decision table, both
workspace-scoped with member read policies and service-role writes. It is local and not applied to
production. The follow-up migration `20261129030000_market_brief_usage.sql` includes both tables in
workspace usage accounting. Each result stores the plan, per-question status, attempts, findings,
gaps, and a comparison with the previous run of the same scope key. The latest successful brief is
readable by workspace members; only `collect.run` members see the run control.

Discovery findings can suggest candidate competitors from public web hosts. A fixed skip list
excludes news, social and directory hosts, and known competitor URLs; a news-only discovery run
yields no candidates. The owner confirms or dismisses a suggestion through `items.manage`. A
confirmation updates the existing `competitors` registry and links its ID; a dismissal writes a
`market_candidate_decisions` row without creating a second registry. Repeated decisions upsert one
row per workspace and candidate key.

The first release does not use model-assisted planning, extract entity names beyond hostnames, claim
opportunities beyond a goal-match marker, or run on a schedule. Those remain separate product and
owner decisions. The manual Search Now path remains available for collecting evidence.

## Related documents

- `docs/db.md` — schema, RLS, and workspace scope.
- `docs/deploy.md` — variants, environment variables, workers, health, and CI.
- `docs/design.legacy.md` — previous visual tokens (archived, do not extend).
- `docs/design.md` — Raily-first direction (current).
- `docs/css.md` — cascade layers, stylesheet ownership, and mounting rules.
- `packaging/README.md` — device-agent build, installer, signing, and verification status.
