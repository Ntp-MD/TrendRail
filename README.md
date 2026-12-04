# TrendRail

TrendRail is a Next.js 16 and Supabase market and competitor intelligence workspace deployed on Vercel. In Open Access mode (`OPEN_ACCESS=1`), visitors open the dashboard directly with no login or workspace switching, backed by the configured owner workspace scope.

## Quick start

Requirements: Node 22 and Python 3.12.

```bash
npm ci
pip install -r requirements-dev.txt
```

- `npm run dev:mockup` — runs the offline fixture dashboard at `http://127.0.0.1:3000/` (never connects to Supabase).
- `npm run dev:prod -- 3001` — runs the Supabase-backed app at `http://127.0.0.1:3001/` using root `.env.local` (set `OPEN_ACCESS=1` with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_USER_ID` for local Open Access mode).
- `npm run dev` — runs both dev servers concurrently.

Ask the owner for `.env.local` values. Never commit `.env.local` or secrets.

## Deployments

- **prod** — `https://trendrail.vercel.app` (`APP_VARIANT=prod`) — writable Vercel deployment connected to Supabase.
- **mockup** — `https://trendrail-mockup.vercel.app` (`APP_VARIANT=mockup`) — read-only fixture preview with no login and no database access.

See [docs/deploy.md](docs/deploy.md) for environment variables, Vercel Cron jobs, and release rules.

## Project map

- `apps/web/` — Next.js 16 App Router dashboard, Chronicle stylesheets, hosted collectors, Raily chat widget, Lead Studio, and cron/API routes.
- `supabase/migrations/` — 44 append-only SQL migrations (`20261110000000_init.sql` through `20261203010000_daily_monitor_cron.sql`).
- `docs/` — architecture, database schema, deployment, Chronicle design system, Raily guide, and brand assets.
- `scripts/` — dev launchers, preflight boundary checks, fixture generator, health probe, mockup smoke audit, and Supabase backup utility.
- `tests/` — Python unit tests (`tests/python/`) and Node tests (`tests/node/`).
- Dormant directories kept in repo: `apps/worker/` (historical Node worker), `backend/` (Python collector API and paused customer device agent), and `packaging/` (Windows device-agent installer; see [packaging/README.md](packaging/README.md)).

## Checks

```bash
npm run preflight
npm run lint
npm run build
npm test
npm run audit:mockup
```

Python tests force a local JSON adapter and never write to Supabase. Working rules and CSS/HTML architecture standards live in [AGENTS.md](AGENTS.md).

## Documentation

- [Documentation index](docs/index.md)
- [Architecture](docs/architecture.md)
- [Database](docs/db.md)
- [Deploy and operations](docs/deploy.md)
- [Design system and mockup](docs/design.md)
- [Raily and Lead Studio](docs/raily.md)

## License

Private and proprietary. See [LICENSE](LICENSE).

## Skill Agent

https://github.com/alibaba/open-code-review
https://github.com/heydamir/unslop
