# TrendRail — agent instructions

TrendRail is a social intelligence dashboard for collecting and researching content.
Preserve the existing product behavior, workspace isolation, and manual collection model.
Code is the source of truth for current behavior.

# Must always read

C:\Users\ITOP\AppData\Roaming\Zed\AGENTS.md

## Project map

- `apps/web/`: Next.js App Router and three deployment variants.
- `backend/`: Python API, legacy services, and collector framework; the Python worker runs
  `collect` jobs locally. `apps/worker/` handles legacy `fetch` and `refresh_views` jobs.
- `legacy/`: static UI still served by the Python API. Keep it unless the owner explicitly
  requests its removal. Next and legacy CSS are separate copies.
- `supabase/migrations/`: append-only schema history. `data/` and `sessions/` are local,
  ignored runtime data; never commit them or edit generated build output.

## Local development

- `npm run dev` or `npm run dev:prod` serves both local entry points on the same origin.
  `http://127.0.0.1:3000/` opens the authenticated production-backed app at `/live`.
  `http://127.0.0.1:3000/mock` opens the fixture-only dashboard at `/mock/live`.
  Local prod uses the root `.env.local`. Writes affect the configured database.
- The combined launcher manages a fixture-only Next.js process on the next loopback
  port. For fixture work without a local prod env, run `npm run dev:mockup` by itself.

## Boundaries

- On Vercel, keep `/` mock-only, without Supabase, worker, or network calls.
  `APP_VARIANT=mockup`
  serves `/live/*` from fixtures, without login or Supabase. `prod` is the data and write
  deployment. The `live` deployment is retired with `LIVE_RETIRED=1`; preserve its rollback
  behavior and `/api/health`. Never merge the variants or put service credentials in mockup
  or live.
- Use the same dashboard UI for mockup and prod so presentation and UX/UI audits stay current.
  When prod UI or data shapes change, update the mockup fixtures and verify the affected mockup
  screens in the same change. Keep fixture data fixed and mockup writes isolated from prod.
  Do not publish production workspace data as mockup fixtures without explicit authorization.
- Prod access uses verified identity and active workspace membership, with the configured
  owner allowed through. Scope reads and writes to the workspace, enforce permissions, and
  fail closed. Keep the Supabase service role server/worker-only; never expose it through
  `NEXT_PUBLIC_`, browser code, or committed environment files.
- Preserve invite-only account creation, owner-issued account invites, existing-user workspace
  invites, and revocable, scoped client share links. Do not replace membership checks with
  legacy invite allowlists or introduce an auth bypass.
- Collection is manual-only. Collectors run locally, not on Vercel; do not add a scheduler
  or change source integration without owner approval. Prefer Python stdlib; Playwright is
  reserved for the existing TikTok and ad collectors.
- Do not delete user data in `data/`, `sessions/`, or Supabase, or add destructive UI,
  without explicit confirmation. Never modify an applied migration; append a new one.
- Do not restore or recreate deleted files without the owner's explicit approval.
- Ask the owner before adding dependencies or changing the framework/toolchain, schema/RLS/
  storage, source list, API contract, authentication, public exposure/CORS, deployment,
  domains, environment settings, or collector integration plan. Ask before business decisions
  such as keywords, KPIs, content strategy, or LINE OA.

## Verification

Run what the change touches, and say so when a check fails or is skipped. Tests live on
fixtures and local adapters — never Supabase. The forced local adapter stays in
`tests/test_core.py`.

Pick the checks by what changed:

- Python — `python -m unittest discover -s tests`, then `python -m py_compile backend/server.py backend/db.py backend/pw_login.py`.
- Web — `npx tsc --noEmit -p apps/web/tsconfig.json`.
- Worker — `npm run typecheck`.
- A module with Node fixtures — `node --test tests/*.test.cjs`.
- Build config or shared types — `npm run build`.
- UI or API — smoke the affected routes and the variants they touch. Use fixtures or
  disposable local data; never write to prod without authorization.
- Docs — confirm the relative links you changed still resolve.

Python Playwright and Chromium are installed. For a browser check, write a separate headless
script in a temporary location and leave the owner's browser alone.

On code changes, run the relevant Biome/Ruff lint and format checks on the files you touched.
CI runs `npm run lint` and `npm run format:check` over the tree. Windows CRLF creates
whole-tree format noise, so check touched files and let Linux CI decide.

Report what changed, the exact checks and their results, any owner action needed, and
whatever is still unfinished.
