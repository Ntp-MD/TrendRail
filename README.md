# TrendRail

**Social intelligence for content research.**

TrendRail brings social content, news, and advertising research into one dashboard. It helps
teams collect results by keyword, review their sources, and organize material for further work.

> Proprietary software. All rights reserved.

[Open the dashboard](https://trendrail.vercel.app) ·
[Explore the mockup](https://trendrail-mockup.vercel.app) ·
[Documentation](docs/README.md)

## Capabilities

- **Collect:** search YouTube, Google News, TikTok, Facebook Ads Library, and TikTok Creative
  Center through the existing collectors.
- **Review:** search and filter stored items by text, source, and date; inspect source links and metrics.
- **Organize:** manage items, archive or restore them, and export data as CSV or JSON.
- **Share:** send read-only client share links scoped to a workspace or keyword set, or
  explore the separate mockup with sample data.

Collection runs through a local worker and Python API; source availability and login
requirements vary. The mockup uses fixtures and does not connect to production data.

## Architecture

Next.js serves the three Vercel variants and reads Supabase directly. Supabase also holds
the job queue. Collection is **manual-only**: clicking Collect (or calling the API/script)
creates a job, and the Python worker `python -m backend.collectors.worker` runs it
in-process. There is no scheduler and no auto search/collect. A small TypeScript worker
still handles the legacy `fetch` / `refresh_views` jobs, and the legacy static dashboard
remains available through the Python server. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Layout

```
apps/
  web/        Next.js app; 3 Vercel variants via APP_VARIANT (mockup/prod/live)
  worker/     Legacy TypeScript worker: fetch / refresh_views jobs only
backend/
  server.py   Entrypoint (`python backend/server.py`) + test re-exports
  runtime.py  Paths, env, locks, progress, cancel state
  api/        HTTP handler and JSON/static response helpers
  services/   Items, archive/trash, import/export, profiles, status, legacy sources
  collectors/ registry, adapters (gdelt, gnews), quality gate, store, Python worker
  db.py       Supabase PostgREST/Storage adapter
legacy/       Old static dashboard served by the Python API at `/` and `/live/`
supabase/     SQL migrations (append-only)
scripts/      Health check, backups, record-id backfill, import, baseline capture
tests/        Python unittest + Node fixture/contract tests
e2e/          Read-only Playwright variant tests (CI)
docs/         Documentation and plans (see docs/README.md)
data/         Runtime only: reports, logical backups (gitignored)
sessions/     Playwright login sessions (gitignored)
```

## Run

Node 22 and Python 3.12 are the pinned runtimes. Configure the environment using
`.env.example` and [the deployment guide](docs/DEPLOY.md) before running the live application.

```bash
# Next app
npm ci
npm run dev                 # http://localhost:3000

# Python API + legacy static UI (Search Now / Refresh views need it)
python backend/server.py    # http://127.0.0.1:8000

# Collector worker: runs queued collect jobs in-process (manual collections only)
python -m backend.collectors.worker

# Legacy worker (separate terminal; fetch / refresh_views jobs only)
npm run build:worker
node --env-file=.env.local apps/worker/dist/index.js

# Tests
python -m unittest discover -s tests

# Lint / format (dev only)
pip install -r requirements-dev.txt
npm run lint
npm run format:check

# Playwright collectors only (TikTok / FB Ads / TikTok Ads)
pip install -r requirements.txt
```

Node is pinned in `.nvmrc` and `engines.node`; Python in `.python-version`. Backend code is
stdlib-only and runs on Python 3.10+; Playwright is pinned in
`requirements.txt` to match the Playwright version the collectors use. Web lint/format uses Biome (`biome.json`), Python
uses Ruff (`pyproject.toml`); `npm run format` applies fixes.

### E2E smoke

`e2e/` checks the three deployed variants. Read-only tests run in CI; the prod write test
creates one disposable item and deletes it, so it runs only with owner credentials:

```bash
python -m playwright install chromium
npm run test:e2e

# Prod filter + archive/trash lifecycle (writes one temp item)
E2E_PROD_EMAIL=owner@example.com E2E_PROD_PASSWORD=... npm run test:e2e
```

URLs default to the Vercel deployments; override with `E2E_MOCKUP_URL`, `E2E_LIVE_URL`,
`E2E_PROD_URL`.

## Collector framework

`backend/collectors/` keeps the registry, per-provider adapters, quality gate, dry-run
writing, targeted persistence, and the Python worker. Enabled keyword connectors are
`gnews_search` (Google News RSS, live) and `gdelt_doc` (approved; the provider currently
throttles this network with HTTP 429). Other connectors stay disabled. GNews runs through
the worker → quality gate → `items`; the deployed prod app reports **357 active items**
(2026-11-15). Collector rows are workspace-scoped since
`20261115000000_workspaces.sql`. Collector tables are included in the logical backup:
`scripts/backup_supabase.py` writes them with the other app tables, and the manual dumps
under `data/backups/` are the current restore point.

```bash
python -m backend.collectors.dry_run --connector gnews_search --keyword SEO --limit 20 --show-sample 5
```

Collections are manual-only — no scheduler and no `scheduled` job mode. Options that matter:
`COLLECTOR_WRITE_ENABLED=1` to allow writes, `COLLECT_CONNECTORS` for what the Collect button
enqueues. `20261113000000_collector_sources.sql` adds `gdelt` to the item/source checks and
`20261114000000_items_lineage.sql` adds `items.record_id` / `keyword_key`.

### Open collector/ops items (2026-11-15)

- **GDELT live sample — pending provider throttle.** The public API still returns
  `429 Too Many Requests` from this network (rechecked 2026-11-15), so the 50–100-record
  live sample review is pending. When it answers:
  `python -m backend.collectors.dry_run --connector gdelt_doc --keyword <keyword> --limit 100 --show-sample 20`,
  review the sample under `data/reports/`, then add `gdelt_doc` to `COLLECT_CONNECTORS`
  (`gnews_search,gdelt_doc`) and restart the worker.
- **GNews feed terms — owner confirmation.** It collects under `rights: existing`, but the
  Google News RSS terms are personal, non-commercial use only; the owner should confirm that
  relying on it remains acceptable for the product.
- **Next source — owner decision.** GDELT is the only approved new connector; the next
  candidate and its order are undecided (Bluesky, Google Trends Thailand, YouTube channel
  feeds, Wikimedia, Mastodon, RSSHub, Common Crawl, data.go.th, Jetstream). Also decide
  whether the Playwright ad collectors keep their current behavior.
- **Suspend the old Render API — done.** `social-tracker-api` is no longer in the Render
  workspace (verified 2026-11-16: only `Mod-Vite` remains). `Dockerfile` and `render.yaml`
  were removed, so the no-auth public API can no longer be deployed.
- **Supabase backups and restore drill — owner action.** The Supabase project lists no
  platform backups and PITR is off, so the manual logical dumps are the only restore point.
  Run the quarterly drill by loading a `data/backups/backup-<stamp>/` into a scratch project
  and checking it with `scripts/check_health.py` and the read-only E2E tests.
- **Monitoring — owner action.** The `Health` workflow is scheduled every 30 minutes but
  GitHub ran it with 4–8-hour gaps (still true on 2026-11-15); keep watching through the
  planned 2026-11-18 window.
- **Restart the local workers — owner action.** After the 2026-11-15 workspace rollout,
  start `python -m backend.collectors.worker` and the legacy Node worker. Prod health showed
  the collector worker stale since 2026-11-14 15:08 UTC, and scoped jobs need the current
  code.

## Observability

- `GET /api/health` reports item counts and the worker heartbeat (`stale` after 5 minutes).
- The Next proxy and the Python API emit JSON logs with a `request_id` per request.
- `.github/workflows/health.yml` runs on a GitHub schedule (best-effort; observed gaps are
  hours, not exactly 30 minutes) against prod + live, opens or updates a
  `Health check failing` issue on endpoint failure, and closes it after recovery. A stopped
  local worker is only a warning.
- To test the alert path: `gh workflow run health.yml -f simulate_failure=true`.

Copy `.env.example` to `.env.local` for the Python side. The Next app reads its env from
`apps/web/.env.local` or the host's environment.

## Deployments

| Variant | URL | Data | Writes |
|---|---|---|---|
| `mockup` | `https://trendrail-mockup.vercel.app` | fixture data (no Supabase) | no |
| `prod` | staging `https://trendrail.prod.vercel.app` → production `https://trendrail.vercel.app` | Supabase | yes |
| `live` | `https://trendrail-live.vercel.app` | none — **retired 2026-11-15**: serves `/retired` (`LIVE_RETIRED=1`); `/api/health` still returns 200 |

The same codebase runs all three; `APP_VARIANT` selects behavior. Features ship to the
staging URL first and the production domain is updated once verified; the public `live`
project is retired, so read-only access now goes through workspace share links. See
[docs/DEPLOY.md](docs/DEPLOY.md).

## Docs

Start at [docs/README.md](docs/README.md). Working rules are in [AGENTS.md](AGENTS.md).
There is no open work register; collector/ops items are listed under
[Collector framework](#collector-framework). `docs/plans/` holds a
[menu design reference](docs/plans/MENU-REDESIGN-PLAN.md) for stable URLs and focused Settings,
plus a separate [performance/loading plan](docs/plans/PERFORMANCE-AND-LOADING-PLAN.md)
covering measurement, data reads, navigation, polling and streaming. Runtime implementation
has not started for either plan.

## License

TrendRail is proprietary software and is not offered under an open-source license.
Copyright © 2026 TrendRail. All rights reserved. See [LICENSE](LICENSE) for terms;
third-party dependencies retain their respective licenses.

Security reports: [SECURITY.md](SECURITY.md). Contributor guidance for authorized
maintainers: [CONTRIBUTING.md](CONTRIBUTING.md).
