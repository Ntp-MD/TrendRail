# Deploy

How TrendRail is built, configured, and run. Vercel project settings live in the dashboard.
The cloud collector’s function configuration lives in `apps/web/vercel.json`.

## Deployments

- **prod** — `https://trendrail.vercel.app`, `APP_VARIANT=prod` (default). Serves real workspace
  data. Supabase SSR login plus owner/workspace gate. The only writable variant.
- **mockup** — `https://trendrail-mockup.vercel.app`, `APP_VARIANT=mockup`. Serves `/live/*` from
  committed fixtures. No login, no Supabase. Writes blocked by `assertWritable()`.

The live variant is no longer deployed. Its code path remains retired by default.

`apps/web/lib/variant.ts`: `isWritable()` is true only for prod. `assertWritable()` throws
`Read-only deployment: writes are disabled`.

`apps/web/proxy.ts` gates variants. Matchers: `/`, `/live`, `/live/:path*`, `/api/:path*`,
`/join/:path*`, `/share/:path*`. It adds `x-request-id` to every response and logs JSON on 5xx.

- **mockup**: every data function returns fixture data, so nothing reaches Supabase. `/api/*`,
  `/share*`, and `/join*` redirect to `/`. No login.
- **live** (no deployment): `LIVE_RETIRED=1` sends everything except `/retired` and `/api/health` to `/retired`.
  Keep `/api/health` green. Rollback (`LIVE_RETIRED!=1`) sends `/` to `/live`, blocks writes with
  403, gates `/live/settings*`, `/live/trash*`, edit and share routes, and uses live read views via
  `LIVE_READ_ANON`.
- **prod**: missing `SUPABASE_USER_ID` or Supabase public config gives 503. Unexpected auth errors
  give 503. No user gives 401 for writes and a redirect to `/login` for reads. Access requires owner
  or active workspace membership. A signed-in user can visit a workspace invite page to claim a valid token. Fails
  closed.

`/` is in the auth matcher. A `beforeFiles` rewrite maps `/` to `/live` internally in every variant.
In prod an unauthenticated `/` redirects to `/login`; in mockup it serves the fixture dashboard
without login; in live the retired branch redirects `/` to `/live`.

Live rollback only: `LIVE_RETIRED=0` serves read-only `/live`, `LIVE_READ_ANON=1` uses the anon key
with `live_items` / `live_source_status` views. Never merge variants or put service credentials in
mockup or live.

## Vercel

Redirects and rewrites come from `apps/web/next.config.ts`:

- `/dashboard-live.html`, `/dashboard.html`, `/app/dashboard.html` redirect to `/live`
- deployed builds use `basePath=""` and `distDir=".next"`, with no `/mock` rewrite; all dev-only
  behavior is gated by `TRENDRAIL_DEV_MODE` and inert in production
- `.vercel/project.json` links the root to the Vercel project whose id is
  `prj_r59l1bLtDp4uf7c9xnbWv8aqw2Ks` (`trendrail`). Its `projectName` field still reads
  `social-tracker`, a stale name; the id is what matters. The file is gitignored.

CI has no deploy step. Vercel deploys from git pushes directly.

## Git push deploys

- GitHub remote: `https://github.com/Ntp-MD/TrendRail.git`; Vercel team `ntpsrms-projects`.
- Two Vercel projects connect to that repository: `trendrail` and `trendrail-mockup`. Each has
  production deployments with `githubCommitRef: main`.
- A push to `main` starts a production deployment on both projects. There is no preview gate.
  Push to a non-`main` branch first if you want preview deployments before production.
- GitHub Actions workflows are disabled/removed; run checks locally before pushing to `main`.
- The Vercel CLI is authenticated as `ntp-md` locally. `vercel whoami` and
  `vercel teams list --format json` confirm the account and team.

Check the chain before and after a push:

- `git status -sb` — uncommitted changes; nothing here reaches GitHub.
- `git log origin/main..HEAD` — commits that exist locally but have not been pushed.
- `git push origin main`
- `vercel ls trendrail --format json` — repeat for `trendrail-mockup`. The
  newest deployment should carry `githubCommitRef: main` and the pushed commit sha.
- Before the push: show the diff and local check results to the owner and wait for explicit
  approval. No CI or Vercel gate enforces this step.
- After the push: `python scripts/check_health.py` and smoke-test the affected routes in prod
  and mockup.

Never force-push. Keep secrets out of commits. The two deployments share one UI but hold separate
environment settings in the Vercel dashboard.

## Local development

Two local Next processes can run at the same time. `npm run dev:mockup` serves fixtures on
`http://127.0.0.1:3000/` with `distDir=".next-mockup"`. `npm run dev:prod -- 3001` serves the
authenticated production-backed app on `http://127.0.0.1:3001/` with `distDir=".next-local-prod"`
and root `.env.local`. Each port opens directly on its dashboard through the internal `/` → `/live`
rewrite. There is no `/mock` proxy or path-based variant. `scripts/dev.mjs` sets
`NEXT_PUBLIC_SITE_URL` from the chosen port so login callbacks resolve; Supabase Auth must allow
`http://localhost:3001/auth/callback` as a redirect URL.

`scripts/dev-env.mjs` blanks `SUPABASE_*`, `NEXT_PUBLIC_SUPABASE_*`, `VERCEL_*`, and `E2E_PROD_*` in
the mockup process, so that process cannot reach the database even while prod runs beside it.

The Python API also serves the legacy static UI: `python backend/server.py` binds `127.0.0.1:8000`,
serving `/` and `/live` from `legacy/`. It is local-only and separate from the Next `live` variant.

## Build and checks

Node 22 (`.nvmrc`, `engines.node`), Python 3.12 (`.python-version`). `apps/web` uses Next 16, React
19, `@supabase/ssr`. `apps/worker` is TypeScript ESM.

- `npm run build` — build web, then worker
- `npx tsc --noEmit -p apps/web/tsconfig.json` — web typecheck (CI uses this; there is no web
  script)
- `npm run typecheck` — worker typecheck
- `python -m unittest discover -s tests/python` — Python tests
- `node --test tests/node/*.test.cjs` — web/worker fixture tests
- `npm run lint` — Biome over `apps`, Ruff over `backend tests scripts e2e`
- `npm run format:check` — Biome/Ruff format check
- `npm run test:e2e` — read-only Playwright E2E

Run checks locally before pushing to `main`; on Windows, run lint/format on touched files only to avoid CRLF noise.

Python tests force the JSON adapter via `tests/python/test_core.py`; they never touch Supabase.

## Environment variables

Names and defaults below come from `.env.example`. Server-only values never go in `NEXT_PUBLIC_`.

Supabase and auth:

- `SUPABASE_URL` — example project URL; server, backend, Node worker
- `SUPABASE_SERVICE_ROLE_KEY` — empty; server, backend, Node worker, never browser
- `SUPABASE_USER_ID` — empty (owner uuid); server, backend, Node worker; required for prod auth
- `SUPABASE_STRICT` — `1`; `0` falls back to `data/*.json` in `backend/db.py`
- `NEXT_PUBLIC_SUPABASE_URL` — empty; public, anon/publishable only
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — empty; public, anon/publishable only
- `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000`; prod uses `https://trendrail.vercel.app`
- `GOOGLE_LOGIN_ENABLED` — `0`, button visible but disabled
- `LIVE_RETIRED` — `1`, set on the retired live code path only
- `LIVE_READ_ANON` — `0`, rollback only

Supabase Auth must allow new users (needed by invite OTP), have SMTP configured, and allow
`<NEXT_PUBLIC_SITE_URL>/auth/callback` as a redirect. Password and Google sign-in are supported;
magic-link login is disabled. `ALLOW_INVITED_USERS` and `INVITED_EMAILS` are legacy, not the member
gate.

Variant, AI, collector, worker:

- `APP_VARIANT` — `prod`
- `AI_PROVIDER` — optional server AI override (`sensenova` or `gemini`; auto-selects SenseNova when `SENSENOVA_API_KEY` is set, else Gemini)
- `SENSENOVA_API_KEY` — empty; server only, never `NEXT_PUBLIC_`
- `SENSENOVA_BASE_URL` — `https://token.sensenova.ai/v1` (OpenAI-compatible endpoint)
- `SENSENOVA_MODEL` — `sensenova-6.8-flash`
- `GEMINI_API_KEY` — empty; server only, never `NEXT_PUBLIC_`
- `GEMINI_MODEL` — `gemini-3.1-flash-lite`
- Settings > Profiles > Collect calls an authenticated server action once per saved keyword.
  YouTube, Google News RSS, Google Trends TH RSS, and Wikipedia TH pageviews run directly on
  the web, while Web search (Exa) uses Agent Reach via the on-demand Vercel Python function
  (`/api/reach_youtube`). All five run without a local worker or provider key. The action saves
  new items in the active workspace and reports duplicates, failed sources and sources skipped by
  the profile. Workspace integrations must be enabled. An empty profile source list uses all
  enabled web sources, and `*` collects full Thai rankings from Google Trends TH and Wikipedia TH.
- The action signs its request to `/api/reach_youtube` with the existing server-side
  `SUPABASE_SERVICE_ROLE_KEY` (and `X-Reach-Channel: web` for Web search, defaulting to
  `youtube`). Both runtimes need the same value. When the local Python virtualenv exists,
  `npm run dev:prod` runs `apps/web/api/reach_youtube.py` on loopback via
  `REACH_YOUTUBE_LOCAL_URL` (ignored on Vercel) and falls back to the hosted function
  otherwise. A protected Vercel preview needs its project’s
  `VERCEL_AUTOMATION_BYPASS_SECRET` for this internal request.
- `COLLECTOR_WRITE_ENABLED` — `0` (dry-run); `1` enables writes after collector migrations are
  applied
- `ALLOW_ORIGIN` — empty; Python API CORS
- `LOCAL_API` — `http://127.0.0.1:8000`, Node worker to Python API
- `WORKER_POLL_MS` — `2000` in `.env.example` and the Python worker, but `3000` in Node worker code
- `WORKER_LEASE_MS` — `3600000`, both workers
- `WORKER_MAX_ATTEMPTS` — `3`, both workers
- `INTEGRATION_KEY_SECRET` — empty; server only, encrypts saved source API keys at rest
- `DEVICE_AGENT_ENABLED` — unset outside prod; `1` enables the `/api/agent/v1` machine routes and
  device job creation on prod only. Production is set to `0` while the Device Agent method is
  paused.
- `NEXT_PUBLIC_MOCKUP_URL` — mockup origin, demo link on the login page
- `CRON_SECRET` — production-only Vercel secret for the daily competitor price check endpoint.

Internal vars set by tooling or platform: `NODE_ENV`, `TRENDRAIL_DEV_MODE`, `HOST`, `PORT`,
`COMPUTERNAME` (worker id), `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `HEALTH_URLS`, `E2E_*`.

## Hosted collection and legacy workers

Search Now uses Vercel and Supabase with the `hosted` execution target. Existing `server` and
`device` receipts remain separate. A new hosted search marks its workspace's abandoned queued jobs
and expired hosted leases as failed. Run the search again if a hosted job times out.

The Items page can attempt to refresh up to 12 public YouTube items in scope. If YouTube does not
provide a trustworthy count to the Vercel function, the action keeps the saved value. Production
verification observed that unavailable-source path. TikTok, Facebook, and other non-YouTube counts
are outside the hosted refresh.

Both local workers are retired from normal production operation. Keep their historical jobs and
configuration for investigation. An application rollback can restore the previous dispatch
behavior through the prior Vercel deployment. Leave the additive migrations applied, and check
queued or running jobs before resuming any legacy runner.

Node worker, legacy `fetch` and `refresh_views` jobs:

```
npm run build -w apps/worker
node --env-file=../../.env.local dist/index.js   # from apps/worker
```

It polls Supabase `jobs`, heartbeats `worker_status` id=1, claims the oldest `queued` job where
`kind != collect` and `execution_target = server`, drives `LOCAL_API`, and handles cancel, lease,
and retry. It never creates jobs or fetches on a timer.

The Python API it calls is `python backend/server.py` (default `127.0.0.1:8000`). It needs a
workspace scope from `SUPABASE_WORKSPACE_ID` or the `X-TrendRail-Workspace` header and refuses to
start without one.

Python collector worker, `collect` jobs:

```
python -m backend.collectors.worker          # repo root
python -m backend.collectors.worker --once   # one tick
```

It claims `kind=collect` jobs, scopes `db.workspace_id()` to the job's workspace, runs the connector
dry-run, and writes collector records when `COLLECTOR_WRITE_ENABLED=1`. Lease, retry, and cancel
mirror the Node worker.

Both write their own `worker_status` row (`id=1` node, `id=2` python). `/api/health` reports both
for historical visibility. Stale worker heartbeats are expected during hosted operation.

## Daily competitor price checks

In Overview, run a successful manual check on a confirmed competitor's public offer, then enable
automatic checks for that offer. Members with collection permission can enable or pause checks.
Existing targets start paused. Pages that require browser sessions, logins, or JavaScript rendering
are outside the supported coverage. Unreadable or ambiguous prices preserve the last good value.

Vercel Cron runs at 02:00 UTC (09:00 Bangkok time, within the hour on Hobby). The production runner
processes at most four opted-in offers per day across all workspaces, selecting the least recently
selected offers first. When demand exceeds that limit, an individual offer can wait more than a day.
Supabase persists the daily batch and one key per offer and day so repeated invocations reuse the
same budget. Offer results on Overview identify automatic checks. Notifications are out of scope.

Pause an offer from Overview, or pause the entire job in Vercel Project Settings under Cron Jobs.
An already started check can finish after pausing. Vercel does not retry missed runs automatically.
The next daily run selects a new batch, and the existing check path expires abandoned attempts.
Use Check now for an immediate retry. Keep `CRON_SECRET` in the production project only.

## Customer device agent

The device agent is a per-user Windows application that runs browser searches on the customer's
computer. The owner paused this method on 21 November 2026. Production now has
`DEVICE_AGENT_ENABLED=0`; pairing, the Search Now device target, and machine routes are disabled.
One paired-device record is retained, and a read-only shutdown check found zero device jobs. The
device agent does not run in this repository's owner workers.

The feature flag does not close the local application. While paused, machine requests receive
`agent_disabled`; the local agent may mark its credential as needing repair. Close the local app.
The paired record remains available for revocation from Settings if the owner wants it removed.

Previous owner-pilot verification, before the pause: every device migration was applied, one owner
device was paired, and the packaged build was copied into `%LOCALAPPDATA%\Programs\TrendRailAgent`
and verified through pairing, heartbeat, claim, completion, cancellation, crash recovery, pause, and
resume. The generated installer is unsigned and was blocked by Windows SmartScreen. This did not
establish a customer release.

Reactivation procedure (only after an explicit owner decision):

1. Apply the device migrations (`20261120000000` through `20261120000007`) with the service role.
   `000006` fixes Supabase's default anon/authenticated grants on agent objects, and `000007` adds
   attempt recovery and cancellation acknowledgement.
2. Deploy the web app with `DEVICE_AGENT_ENABLED` still unset. Machine routes answer
   `403 agent_disabled`.
3. Update or drain owner Node and Python workers: their claim and lease-recovery queries must filter
   `execution_target = eq.server` before any device job exists.
4. Enable `DEVICE_AGENT_ENABLED=1` on prod and pair one authorized device for the pilot.
5. Create device jobs only for the source/version combinations demonstrated in the pilot.

Building the agent: `scripts/package_agent.ps1` creates `packaging/.venv`, installs
`requirements-agent-build.txt`, stages a Chromium build, runs PyInstaller with
`packaging/TrendRailAgent.spec`, scans the artifact for credentials/runtime data, and writes SHA256
checksums. Add `-Installer` to build the per-user Inno Setup installer from `packaging/agent.iss`
when ISCC is installed. The packaged windowed build cannot run the collection worker with
`python -m`, so the supervisor re-executes the same executable with `--collect-worker` and exchanges
the job and result through temporary files. Output stays under `packaging/dist/` and
`packaging/output/` and is git-ignored. Full build and installer notes, signing requirements, and
artifact layout are in `packaging/README.md`.

Running the agent locally from source (development only):

```
python -m backend.device_agent pair       # prints the code and waits for approval
python -m backend.device_agent run        # opens the local control window and polls for work
python -m backend.device_agent run --no-ui
```

The runtime needs `TRENDRAIL_AGENT_ORIGIN`; `TRENDRAIL_AGENT_DATA_DIR` overrides the default
`%LOCALAPPDATA%\TrendRailAgent`. These are customer-runtime variables, not server ones, so they live
outside `.env.example`. It refuses to start if it inherits `SUPABASE_*`, `BROWSERLESS_TOKEN`,
`GEMINI_API_KEY`, `INTEGRATION_KEY_SECRET`, or `DATABASE_URL`, so never launch it from a shell that
has the server environment. The durable credential is encrypted with Windows DPAPI under
`%LOCALAPPDATA%\TrendRailAgent`; profiles are one per pairing and source. In the dashboard, Settings
lists paired devices with last-seen, pause/resume, revoke, and per-source readiness, and Search Now
offers server or one named device for a single-keyword, single-source browser search.

Recovery:

- An offline or paused device keeps its queued job waiting; the server and the UI report it as
  waiting, never running, and never switch it to the server path.
- If the agent restarts, its next claim recovers its own expired attempts: a requested cancellation
  becomes cancelled, an attempt at the automatic limit becomes a terminal error, and anything else
  returns to the queue for the next attempt.
- A cancellation requested against a running attempt becomes terminal only after the agent
  acknowledges that it stopped; the job then shows `cancelled` with the `cancelled` reason instead
  of staying `running`.
- A login-required or challenged source pauses that device's queued work until the customer
  reconnects the source in the local controls.
- A revoked device, removed membership, or expired 30-day credential fails closed; the customer
  re-pairs. Completed items and receipts are preserved.
- To roll back, unset or set `DEVICE_AGENT_ENABLED=0`. New pairings, claims, and renewals stop;
  revoke devices through Settings so running attempts are invalidated and queued device work is
  cancelled explicitly. Leave the additive migrations in place and keep completed receipts.

The packaged TikTok Ads attempt produced a receipt with zero items. Before a future release, verify
non-zero results and headed-to-headless session reuse for each advertised source, concurrent job
claims and completions on disposable local PostgreSQL, and an authorized pilot and rollback
rehearsal. General Windows distribution also requires a signed installer, clean-profile install,
SmartScreen, upgrade and uninstall checks. See the
[SQL harness](../tests/sql/agent_completion_concurrency.sql) and
[packaging guide](../packaging/README.md).

## Health

`GET /api/health` needs no auth in any variant. It is `force-dynamic` with
`Cache-Control: public, s-maxage=30, stale-while-revalidate=60`.

- `ok:true` with counts `{active, archived, trash}` from `countItems`, proving Supabase connectivity
- `worker: {lastSeen, stale}` on prod and mockup; `worker: null` when the live variant is served
- stale threshold: 5 minutes without a `worker_status.last_seen` heartbeat
- `ok:false` with status 500 on any error, plus an `event:"health_failed"` log

`scripts/check_health.py` checks prod (`HEALTH_URLS` overrides; mockup is not checked). A
failed fetch or `ok:false` fails the check. Missing or stale worker status is only a warning, since
the workers run on the owner's PC and may be offline.

Run `python scripts/check_health.py` manually whenever you want to verify deployed health endpoints.

## Operational rules

- Append migrations; never edit an applied one.
- Do not commit `.env`, `.env.local`, `data/`, `sessions/`, or build output.
- Prod is the only data and write deployment. Never add production workspace data to fixtures
  without authorization.
- New sources, schedulers, framework or toolchain changes, and auth or API contract changes need
  owner approval.
