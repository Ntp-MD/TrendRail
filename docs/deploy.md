# Deploy

How TrendRail is built, configured, and run. Derived from the current tree. No `vercel.json` exists, so Vercel project settings live in the dashboard, not in git.

## Deployments

- **prod** — `https://trendrail.vercel.app`, `APP_VARIANT=prod` (default). Serves real workspace data. Supabase SSR login plus owner/workspace gate. The only writable variant.
- **mockup** — `https://trendrail-mockup.vercel.app`, `APP_VARIANT=mockup`. Serves `/live/*` from committed fixtures. No login, no Supabase. Writes blocked by `assertWritable()`.
- **live** — `https://trendrail-live.vercel.app`, `APP_VARIANT=live`. Retired notice at `/retired`. No auth when retired, read-only otherwise, non-GET/HEAD gets 403 in rollback.

`apps/web/lib/variant.ts`: `isWritable()` is true only for prod. `assertWritable()` throws `Read-only deployment: writes are disabled`.

`apps/web/proxy.ts` gates variants. Matchers: `/`, `/live`, `/live/:path*`, `/api/:path*`, `/join/:path*`, `/share/:path*`. It adds `x-request-id` to every response and logs JSON on 5xx.

- **mockup**: every data function returns fixture data, so nothing reaches Supabase. `/api/*`, `/share*`, and `/join*` redirect to `/`. No login.
- **live**: `LIVE_RETIRED=1` sends everything except `/retired` and `/api/health` to `/retired`. Keep `/api/health` green. Rollback (`LIVE_RETIRED!=1`) sends `/` to `/live`, blocks writes with 403, gates `/live/settings*`, `/live/trash*`, edit and share routes, and uses live read views via `LIVE_READ_ANON`.
- **prod**: missing `SUPABASE_USER_ID` or Supabase public config gives 503. Unexpected auth errors give 503. No user gives 401 for writes and a redirect to `/login` for reads. Access requires owner or active workspace membership when `WORKSPACES_ENABLED=1`; `/live/join/*` is exempt. Fails closed.

`/` is in the auth matcher. A `beforeFiles` rewrite maps `/` to `/live` internally in every variant. In prod an unauthenticated `/` redirects to `/login`; in mockup it serves the fixture dashboard without login; in live the retired branch redirects `/` to `/live`.

Live rollback only: `LIVE_RETIRED=0` serves read-only `/live`, `LIVE_READ_ANON=1` uses the anon key with `live_items` / `live_source_status` views. Never merge variants or put service credentials in mockup or live.

## Vercel

No `vercel.json`. Redirects and rewrites come from `apps/web/next.config.ts`:

- `/dashboard-live.html`, `/dashboard.html`, `/app/dashboard.html` redirect to `/live`
- deployed builds use `basePath=""` and `distDir=".next"`, with no `/mock` rewrite; all dev-only behavior is gated by `TRENDRAIL_DEV_MODE` and inert in production
- `.vercel/project.json` links the root to the Vercel project whose id is `prj_r59l1bLtDp4uf7c9xnbWv8aqw2Ks` (`trendrail`). Its `projectName` field still reads `social-tracker`, a stale name; the id is what matters. The file is gitignored.

CI has no deploy step. Vercel deploys from git pushes directly.

## Git push deploys

- GitHub remote: `https://github.com/Ntp-MD/TrendRail.git`; Vercel team `ntpsrms-projects`.
- Three Vercel projects connect to that repository: `trendrail`, `trendrail-mockup`, and `trendrail-live`. Each has production deployments with `githubCommitRef: main`.
- A push to `main` starts a production deployment on all three projects. There is no preview gate. Push to a non-`main` branch first if you want preview deployments before production.
- CI (`.github/workflows/ci.yml`) runs lint, format, tests, typechecks, and build on push and pull requests, but it does not gate or perform the Vercel deployment.
- The Vercel CLI is authenticated as `ntp-md` locally. `vercel whoami` and `vercel teams list --format json` confirm the account and team.

Check the chain before and after a push:

- `git status -sb` — uncommitted changes; nothing here reaches GitHub.
- `git log origin/main..HEAD` — commits that exist locally but have not been pushed.
- `git push origin main`
- `vercel ls trendrail --format json` — repeat for `trendrail-mockup` and `trendrail-live`. The newest deployment should carry `githubCommitRef: main` and the pushed commit sha.

Never force-push. Keep secrets out of commits. The three deployments share one UI but hold separate environment settings in the Vercel dashboard.

## Local development

Two local Next processes can run at the same time. `npm run dev:mockup` serves fixtures on `http://127.0.0.1:3000/` with `distDir=".next-mockup"`. `npm run dev:prod -- 3001` serves the authenticated production-backed app on `http://127.0.0.1:3001/` with `distDir=".next-local-prod"` and root `.env.local`. Each port opens directly on its dashboard through the internal `/` → `/live` rewrite. There is no `/mock` proxy or path-based variant. `scripts/dev.mjs` sets `NEXT_PUBLIC_SITE_URL` from the chosen port so login callbacks resolve; Supabase Auth must allow `http://localhost:3001/auth/callback` as a redirect URL.

`scripts/dev-env.mjs` blanks `SUPABASE_*`, `NEXT_PUBLIC_SUPABASE_*`, `VERCEL_*`, and `E2E_PROD_*` in the mockup process, so that process cannot reach the database even while prod runs beside it.

The Python API also serves the legacy static UI: `python backend/server.py` binds `127.0.0.1:8000`, serving `/` and `/live` from `legacy/`. It is local-only and separate from the Next `live` variant.

## Build and checks

Node 22 (`.nvmrc`, `engines.node`), Python 3.12 (`.python-version`). `apps/web` uses Next 16, React 19, `@supabase/ssr`. `apps/worker` is TypeScript ESM.

- `npm run build` — build web, then worker
- `npx tsc --noEmit -p apps/web/tsconfig.json` — web typecheck (CI uses this; there is no web script)
- `npm run typecheck` — worker typecheck
- `python -m unittest discover -s tests/python` — Python tests
- `node --test tests/node/*.test.cjs` — web/worker fixture tests
- `npm run lint` — Biome over `apps`, Ruff over `backend tests scripts e2e`
- `npm run format:check` — Biome/Ruff format check
- `npm run test:e2e` — read-only Playwright E2E

CI (`.github/workflows/ci.yml`) runs all of the above on push to `main` and on PRs. Windows CRLF creates whole-tree format noise; check touched files locally and let Linux CI decide.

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
- `WORKSPACES_ENABLED` — `1`; `0` is unsupported and untested
- `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000`; prod uses `https://trendrail.vercel.app`
- `GOOGLE_LOGIN_ENABLED` — `0`, button visible but disabled
- `LIVE_RETIRED` — `1`, set on the live deployment only
- `LIVE_READ_ANON` — `0`, rollback only

Supabase Auth must allow new users (needed by invite OTP), have SMTP configured, and allow `<NEXT_PUBLIC_SITE_URL>/auth/callback` as a redirect. Password and Google sign-in are supported; magic-link login is disabled. `ALLOW_INVITED_USERS` and `INVITED_EMAILS` are legacy, not the member gate.

Variant, AI, collector, worker:

- `APP_VARIANT` — `prod`
- `GEMINI_API_KEY` — empty; server only, never `NEXT_PUBLIC_`
- `GEMINI_MODEL` — `gemini-3.1-flash-lite`
- `COLLECT_CONNECTORS` — `gnews_search`, used by the Settings Collect button
- `COLLECTOR_WRITE_ENABLED` — `0` (dry-run); `1` enables writes after collector migrations are applied
- `ALLOW_ORIGIN` — empty; Python API CORS
- `LOCAL_API` — `http://127.0.0.1:8000`, Node worker to Python API
- `WORKER_POLL_MS` — `2000` in `.env.example` and the Python worker, but `3000` in Node worker code
- `WORKER_LEASE_MS` — `3600000`, both workers
- `WORKER_MAX_ATTEMPTS` — `3`, both workers
- `NEXT_PUBLIC_MOCKUP_URL` — mockup origin, demo link on the login page

Internal vars set by tooling or platform: `NODE_ENV`, `TRENDRAIL_DEV_MODE`, `HOST`, `PORT`, `COMPUTERNAME` (worker id), `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `HEALTH_URLS`, `E2E_*`.

## Workers

Both run locally on the owner's machine. Neither is deployed to Vercel. Neither is scheduled by CI. Collection is manual-only; no cron creates jobs.

Node worker, legacy `fetch` and `refresh_views` jobs:

```
npm run build -w apps/worker
node --env-file=../../.env.local dist/index.js   # from apps/worker
```

It polls Supabase `jobs`, heartbeats `worker_status` id=1, claims the oldest `queued` job where `kind != collect`, drives `LOCAL_API`, and handles cancel, lease, and retry. It never creates jobs or fetches on a timer.

Python collector worker, `collect` jobs:

```
python -m backend.collectors.worker          # repo root
python -m backend.collectors.worker --once   # one tick
```

It claims `kind=collect` jobs, scopes `db.workspace_id()` to the job's workspace, runs the connector dry-run, and writes collector records when `COLLECTOR_WRITE_ENABLED=1`. Lease, retry, and cancel mirror the Node worker.

Both write the same `worker_status` row that `/api/health` reads.

## Health

`GET /api/health` needs no auth in any variant. It is `force-dynamic` with `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`.

- `ok:true` with counts `{active, archived, trash}` from `countItems`, proving Supabase connectivity
- `worker: {lastSeen, stale}` on prod and mockup; `worker: null` on live
- stale threshold: 5 minutes without a `worker_status.last_seen` heartbeat
- `ok:false` with status 500 on any error, plus an `event:"health_failed"` log

`scripts/check_health.py` checks prod and live (`HEALTH_URLS` overrides; mockup is not checked). A failed fetch or `ok:false` fails the check. Missing or stale worker status is only a warning, since the workers run on the owner's PC and may be offline.

`.github/workflows/health.yml` runs every 30 minutes and on dispatch, opening or updating a "Health check failing" issue on failure and closing it on recovery.

## Operational rules

- Append migrations; never edit an applied one.
- Do not commit `.env`, `.env.local`, `data/`, `sessions/`, or build output.
- Prod is the only data and write deployment. Never add production workspace data to fixtures without authorization.
- New sources, schedulers, framework or toolchain changes, and auth or API contract changes need owner approval.
