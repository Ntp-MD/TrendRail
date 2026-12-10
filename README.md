# TrendRail

TrendRail is a Thai-first AI marketing assistant and competitor intelligence platform built with Next.js 16 and Supabase, powered by **Raily**. Its product direction follows a two-tier ecosystem model: a zero-friction Free No-Login chat grounded in live Thai market consensus, converting into a logged-in Workspace Command Center with private brand memory, documents, and competitor monitoring.

See [docs/master-plan.md](docs/master-plan.md) for the complete Ecosystem Lock-in and Consensus-First RAG Master Plan, QA gates, and North Star Scorecard.

## Quick start

Requirements: Node 22 and Python 3.12.

```bash
npm ci
pip install -r requirements-dev.txt
```

- `npm run dev` (or `npm run dev:prod`) — runs the Supabase-backed app at `http://127.0.0.1:3000/` using root `.env.local` (set `OPEN_ACCESS=1` with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_USER_ID` for local Open Access mode).

Ask the owner for `.env.local` values. Never commit `.env.local` or secrets.

## Deployments

- **prod** — `https://trendrail.vercel.app` (`APP_VARIANT=prod`) — writable Vercel deployment connected to Supabase.

See [docs/deploy.md](docs/deploy.md) for environment variables, Vercel Cron jobs, and release rules.

## Project map

- `apps/web/` — Next.js 16 App Router web app, Kyoto Indigo stylesheets, Raily assistant and knowledge engine (`lib/rail/`), competitor URL monitoring (`lib/analysis/`), Thai marketing calendar (`lib/forecast/`), and cron/API routes.
- `supabase/migrations/` — append-only SQL migrations for workspace scoping, competitor monitoring, Raily foundation, and guest quotas.
- `docs/` — product master plan, architecture, database schema, deployment, Kyoto Indigo design system, Raily guide, and brand assets.
- `scripts/` — dev launchers, preflight boundary checks, fixture generator, health probe, and Supabase backup utility.
- `tests/` — Python unit tests (`tests/python/`) and Node tests (`tests/node/`).
- Dormant directories kept in repo: `apps/worker/` (historical Node worker), `backend/` (Python collector API and paired customer device agent), and `packaging/` (Windows device-agent installer; see [packaging/README.md](packaging/README.md)).

## Checks

```bash
npm run preflight
npm run lint
npm run build
npm test
```

Python tests force a local JSON adapter and never write to Supabase. Working rules, DSH delegation, and CSS/HTML architecture standards live in [AGENTS.md](AGENTS.md).

## Documentation

- [Master Plan](docs/master-plan.md)
- [Documentation index](docs/index.md)
- [Architecture](docs/architecture.md)
- [Database](docs/db.md)
- [Deploy and operations](docs/deploy.md)
- [Design system](docs/design.md)
- [Raily Assistant](docs/raily.md)
- [DSH coding gate](docs/dsh-gate.md)

## License

Private and proprietary. See [LICENSE](LICENSE).
