# TrendRail

Social intelligence dashboard for collecting and researching content. Manual collection only, workspace-isolated, with one UI shared across deployments.

## Quick start

Requirements: Node 22, Python 3.12.

```
npm ci
pip install -r requirements-dev.txt
```

Local prod needs a root `.env.local` with Supabase and auth settings. With it in place:

```
npm run dev
```

- `http://127.0.0.1:3000/live` — authenticated prod-backed app. Writes hit the database configured in `.env.local`.

Without a prod env, run `npm run dev:mockup` for the fixture-only dashboard at `http://127.0.0.1:3000/live`. Stop the prod server first: only one Next process runs on port 3000 at a time, and there is no separate `/mock` origin.

The Python API is separate. `python backend/server.py` serves the collector API and the legacy static UI on `127.0.0.1:8000`.

Ask the owner for environment values. Do not commit `.env.local`.

## Deployments

- prod — `https://trendrail.vercel.app` — data and writes, login required.
- mockup — `https://trendrail-mockup.vercel.app` — fixtures only, no login.
- live — `https://trendrail-live.vercel.app` — retired; redirects to `/retired` while `/api/health` stays available.

Details: [docs/deploy.md](docs/deploy.md).

## Project map

- `apps/web/` — Next.js App Router app. Three variants selected by `APP_VARIANT`; the real dashboard is `app/live/(shell)/`.
- `apps/worker/` — Node worker for legacy `fetch` and `refresh_views` jobs.
- `backend/` — Python API, storage adapter, collector framework, and the Python worker for `collect` jobs.
- `legacy/` — static UI still served by the Python API, with its own CSS copy.
- `supabase/migrations/` — append-only schema history.

Schema, RLS, and workspace scope: [docs/db.md](docs/db.md). Visual tokens: [docs/design.md](docs/design.md).

## Checks

```
npm run lint
npm run build
python -m unittest discover -s tests/python
node --test tests/node/*.test.cjs
```

Python tests force a local JSON adapter, so they never touch Supabase. The full per-change verification matrix and the working rules live in [AGENTS.md](AGENTS.md).

## Docs

- [Deploy and configuration](docs/deploy.md)
- [Database](docs/db.md)
- [Design system](docs/design.md)
- [Mockup audit workflow](docs/mockup.md)
- [Feature backlog](docs/feature-backlog.md)

## License

Private and proprietary. See [LICENSE](LICENSE).
