# Deploy and Operations

## Runtime requirements

- Node 22 (`.nvmrc`, `engines.node`) for `apps/web/`, `apps/worker/`, and Node tests.
- Python 3.12 (`.python-version`) for verification scripts (`scripts/smoke_mockup.py`, `scripts/check_health.py`), unit tests, and Ruff linting.
- Web stack: Next.js 16, React 19, `@supabase/ssr`.

## Local development

Two Next.js dev servers can run side by side using distinct build directories configured in `apps/web/next.config.ts`:

- `npm run dev:mockup` — runs the offline fixture dashboard at `http://127.0.0.1:3000/` (`distDir=".next-mockup"`). `scripts/dev-env.mjs` blanks `SUPABASE_*`, `NEXT_PUBLIC_SUPABASE_*`, `VERCEL_*`, and `E2E_PROD_*` so mockup never contacts Supabase.
- `npm run dev:prod -- 3001` — runs the Supabase-backed app at `http://127.0.0.1:3001/` (`distDir=".next-local-prod"`) using root `.env.local`. Set `OPEN_ACCESS=1` together with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_USER_ID` to run Open Access locally.
- `npm run dev` — starts both mockup and local prod concurrently.

Never commit `.env`, `.env.local`, `data/`, `sessions/`, or `.next*` directories.

## Environment variables

Server-only secrets must never use the `NEXT_PUBLIC_` prefix.

Core and Open Access:

- `APP_VARIANT` — `"prod"` (default), `"mockup"`, or `"live"`.
- `OPEN_ACCESS` — `"1"` enables no-login, no-workspace-switcher operation on `prod`, scoping every visitor to `SUPABASE_USER_ID` and its shared owner workspace.
- `SUPABASE_URL` — Supabase project URL (server-only).
- `SUPABASE_SERVICE_ROLE_KEY` — service-role key (server-only; required for `prod` data access).
- `SUPABASE_USER_ID` — owner user UUID; required for `prod` in both Open Access and auth modes.

Optional Auth and Multi-Workspace mode (used when `OPEN_ACCESS` is not `"1"`):

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` — public Supabase config required by SSR session validation in `proxy.ts`.
- `NEXT_PUBLIC_SITE_URL` — canonical origin (`http://localhost:3001` locally, `https://trendrail.vercel.app` in prod) for Supabase auth redirects.
- `NEXT_PUBLIC_MOCKUP_URL` — optional link to the fixture demo shown on `/login`.
- `GOOGLE_LOGIN_ENABLED` — `"0"` keeps the Google sign-in button disabled.

AI providers and quotas:

- `AI_PROVIDER` — `"sensenova"` or `"gemini"`. When unset, `apps/web` picks SenseNova if `SENSENOVA_API_KEY` is set, otherwise Gemini.
- `SENSENOVA_API_KEY`, `SENSENOVA_BACKUP_API_KEY`, `SENSENOVA_BASE_URL`, `SENSENOVA_MODEL`, `SENSENOVA_MAX_TOKENS` - server-only SenseNova settings. The adapter uses the primary key first and fails over to the backup key on quota, billing, authentication, rate-limit, or service-unavailable responses.
- `GEMINI_API_KEY`, `GEMINI_MODEL` — server-only Gemini settings.
- `AI_MONTHLY_TRIAL_LIMIT` — monthly user quota override (default `20`, range `1..1000`).
- `AI_CHAT_MONTHLY_LIMIT` and `AI_CRON_MONTHLY_LIMIT` — monthly workspace bucket limits (defaults `150` and `60`).

Crons and integrations:

- `CRON_SECRET` — bearer secret protecting Vercel Cron routes on production (`daily-monitor/*` and `competitor-url/daily*`).
- `COMPETITOR_DAILY_CHECKS_ENABLED` — set `"0"` to disable daily competitor price checks; otherwise enabled when `APP_VARIANT=prod`, `VERCEL_ENV=production`, and `CRON_SECRET` is present.
- `DAILY_MONITOR_ACTIVE_DAYS` — active-workspace lookback window in days (default `14`, clamped `7..30`).
- `INTEGRATION_KEY_SECRET` — server-only secret encrypting stored integration API keys.

Raily knowledge and support:

- `RAIL_KNOWLEDGE_ENABLED` — `"true"` enables Raily knowledge retrieval; off by default.
- `RAIL_KNOWLEDGE_ROLLOUT_PERCENT` — canary percentage `0..100` (default `100`); below `100` restricts eligibility to `owner` and `admin`.
- `RAIL_INDEX_SECRET` — bearer secret protecting `GET /api/rail/index`.
- `RAIL_SUPPORT_CHANNEL_LABEL` and `RAIL_SUPPORT_CONTACT_URL` — optional escalation link shown in Raily support cards.

Dormant flags (keep unset or disabled in normal production): `DEVICE_AGENT_ENABLED`, `LIVE_RETIRED`, `LIVE_READ_ANON`, `SUPABASE_STRICT`, `LOCAL_API`, `COLLECTOR_WRITE_ENABLED`.

## Vercel deployments and crons

- Two Vercel projects deploy from `https://github.com/Ntp-MD/TrendRail.git` (`main` branch, team `ntpsrms-projects`): `trendrail` (`https://trendrail.vercel.app`, `APP_VARIANT=prod`) and `trendrail-mockup` (`https://trendrail-mockup.vercel.app`, `APP_VARIANT=mockup`).
- Pushing to `main` triggers immediate production deployments on both Vercel projects with no CI preview gate. Always run local checks, inspect `git status -sb` and `git log origin/main..HEAD`, and wait for explicit owner approval before running `git push origin main`. Never force-push.
- Four Vercel Cron jobs defined in `apps/web/vercel.json` (schedules in UTC): `/api/overview/competitor-url/daily` (`0 2 * * *`), `/api/overview/competitor-url/daily/retry` (`0 4 * * *`), `/api/cron/daily-monitor/collect` (`30 22 * * *`), and `/api/cron/daily-monitor/brief` (`0 23 * * *`).

## Verification and health checks

Run before committing or requesting a push:

- `npm run preflight` — verifies `main` branch, single worktree, and unmodified applied migrations.
- `npx tsc --noEmit -p apps/web/tsconfig.json` and `npm run typecheck` — TypeScript checks for `apps/web` and `apps/worker`.
- `npm run build` — builds `apps/web` and `apps/worker`.
- `npm run lint` — runs Biome over `apps/` and Ruff over `backend/`, `tests/`, `scripts/`, and `e2e/` (note: on some Windows environments `biome.exe` may need to run per-file or check host support).
- `npm test` — runs `preflight`, Python unit tests (`tests/python/`), and Node tests (`tests/node/*.test.cjs`).
- `npm run audit:mockup` — runs `scripts/smoke_mockup.py` against headless Chromium to verify routes and ensure zero Supabase or `/api/` requests.
- `python scripts/check_health.py` — checks `GET /api/health` on deployed production URLs after deployment.
