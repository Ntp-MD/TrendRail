# AGENTS.md — working rules

Operational brief for coding agents in this repo. Keep this file about **rules and commands**.
Status and remaining work live in [`docs/README.md`](docs/README.md); do not duplicate them here.
When owner work remains, keep the single register at `docs/plans/REMAINING-WORK.md` (recreate it
on the first open item).

## 1. System

| Part | What it is |
|---|---|
| `apps/web/` | Next.js App Router; three Vercel variants (`mockup`, `prod`, `live`) selected by `APP_VARIANT` |
| `apps/worker/` | Legacy TypeScript worker on the owner's PC; `fetch` / `refresh_views` jobs (collect jobs run in Python) |
| `backend/` | Python stdlib API + collector framework (`server.py` entrypoint, `api/`, `services/`, `collectors/`, `runtime.py`, `db.py`, `pw_login.py`); serves the legacy static app |
| `legacy/` | Old static UI served by `backend/server.py` at `/` and `/live/` |
| `supabase/migrations/` | Postgres schema, RLS, storage |
| `data/`, `sessions/` | Runtime only; gitignored |

The Next app requires Supabase. The Python side uses Supabase when `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_USER_ID` are set; otherwise it falls back to
`data/*.json`.

## 2. Commands

```bash
# Python API + legacy static UI (127.0.0.1:8000)
python backend/server.py

# Next app (localhost:3000)
npm run dev

# Builds
npm run build                 # web + worker
npm run build:web
npm run build:worker

# Tests / checks
python -m unittest discover -s tests
python -m py_compile backend/server.py backend/db.py backend/pw_login.py
python scripts/verify_workspaces.py --strict     # read-only Supabase workspace checks
npx tsc --noEmit -p apps/web/tsconfig.json
npm run typecheck             # worker

# Collector worker: collect jobs, in-process (no local HTTP API needed)
python -m backend.collectors.worker          # add --once for one poll

# Legacy worker (after build): fetch / refresh_views jobs only
node --env-file=.env.local apps/worker/dist/index.js

# Playwright session login
python backend/pw_login.py tiktok
python backend/pw_login.py facebook
```

## 3. Non-negotiables

- **Keep routes separate.** `/` is mock only: no Supabase, no worker, no network calls.
  Prod `/live` is real data. Mockup also serves `/live/*`, but purely from fixtures
  (every data function returns fixture data when `APP_VARIANT=mockup`) — never Supabase.
  Never merge them.
- **Vercel variants:** `mockup` has no Supabase env and needs no login; it serves `/` plus
  `/live/*` from fixtures for UI review; `live` is retired
  (`LIVE_RETIRED=1` → `/retired`, `/api/health` stays `200`); only `prod` serves data and writes.
  Never copy the service key into `mockup` or `live`.
- **Prod auth:** only `prod` requires login; `mockup` stays public (including its `/live/*`)
  and `live` is retired. Sign-in
  is password or Google; **magic-link login is disabled** (Supabase magic links are only for
  account-invite email verification; password reset goes through `/login` → Forgot password?).
  Access is workspace membership: the platform owner (`SUPABASE_USER_ID`) always passes, every
  other account needs an active membership in a non-archived workspace when
  `WORKSPACES_ENABLED=1`. Do not add a bypass. `ALLOW_INVITED_USERS` / `INVITED_EMAILS` are
  legacy, not the member gate — do not reintroduce them.
- **Invite-only account creation:** only the platform owner generates account invites (Settings).
  A link is open/single-use, the first email binds it, Supabase emails a verification link, and
  `/join/<token>/complete` sets the password and provisions one empty personal workspace.
  Workspace invites are for existing accounts and require owner or `members.manage`.
- **Workspace isolation:** every data row is scoped by `workspace_id`; RLS and app queries must
  fail closed on a missing membership. Keep workspace `service_role` access server/worker-only.
- **Client sharing:** prod `/share/[token]` (revocable, hashed token, 3/7/15/30 days, optional
  keyword scope, optional CSV). `LIVE_READ_ANON`, `live_*` views, `/live/summary` and
  `LIVE_CLIENT_*` are rollback-only; the live project is retired.
- **Service role key stays server/worker side.** Never expose it to the browser, never prefix
  with `NEXT_PUBLIC_`, never commit `.env.local`.
- **No Playwright in serverless.** Vercel cannot run collectors; the worker runs locally.
- **Don't delete `legacy/`.** It is still served by the Python API. Remove only on explicit
  owner instruction.
- **Don't delete user data** (`data/`, `sessions/`, Supabase rows) or add destructive UI
  without confirmation.
- **CSS:** Next styles live in `apps/web/public/assets/css/`; legacy styles in
  `legacy/assets/css/`. Treat them as separate copies and change them only for the task.
  No inline `<style>` in legacy pages.
- **Icons:** inline SVG via `apps/web/components/live/source-icon.tsx`; `legacy/assets/icons/*.png`
  is legacy-only.
- **Tests never touch Supabase.** Keep the forced local adapter in `tests/test_core.py`.
- **Migrations are append-only.** Add a new file in `supabase/migrations/`; never edit one
  that has been applied.
- **Remaining work closes in the same change.** Keep one register at `docs/plans/REMAINING-WORK.md`.
  When an item ships or is declined, remove it in that same change; delete the register when it
  is empty. Never leave a done item listed as open, never open a second register, and keep docs
  free of claims the code contradicts. A task is not done until its register entry is closed.
- **Don't edit generated output:** `apps/web/.next/`, `apps/worker/dist/`, `__pycache__/`.
- **Small diffs.** Match existing patterns; don't reformat or rename unrelated code.
- **Python stdlib first.** Playwright is approved only for TikTok / FB Ads / TikTok Ads.

## 4. Ask before

- adding a dependency or changing the framework/toolchain
- changing Supabase schema, RLS, storage, source list, or API contract
- exposing the API publicly, widening CORS, or adding auth
- deploying to Vercel/Render, changing DNS, or touching GitHub Pages settings
- changing `APP_VARIANT`, Vercel project env vars/domains, or deployment protection
- deleting user files or rewriting a whole page
- business decisions (keywords, KPI, content strategy, LINE OA)
- changing the collector integration plan

## 5. Verification

Run the checks that match the change; all must pass before claiming done.

1. `python -m unittest discover -s tests` — forced local adapter, never Supabase
2. `python -m py_compile backend/server.py backend/db.py backend/pw_login.py`
3. `npx tsc --noEmit -p apps/web/tsconfig.json` for web changes
4. `npm run typecheck` for worker changes
5. `npm run lint` and `npm run format:check` on the files you touched (biome + ruff; CI runs
   both). On Windows the worktree is CRLF via `core.autocrlf`, so a whole-tree `format:check`
   shows line-ending noise — check the files you changed, and treat Linux CI as the authority.
6. `node --test tests/*.test.cjs` when you touch a module that has a `.test.cjs` fixture
   (CI runs the whole glob)
7. `npm run build` when touching build config or shared types
8. Manual smoke for UI/API changes:
   - `python backend/server.py` → `/`, `/live/`, `/api/status`
   - `npm run dev` → `/live`, filters, CRUD, archive/trash, no console errors
   - Variant smoke: `mockup` `/` 200 and `/live/*` 200 with fixture content (no login);
     `live` (with `LIVE_RETIRED=1`)
     `/` → `/retired`, `/api/health` 200; `prod` full UI and writes, and public
     `/share/[token]` + `/join/[token]` reachable without a session
9. Docs-only changes: verify relative links resolve.

If a check fails, report it. Never claim done with a failing check.

## 6. File map

| Path | Purpose |
|---|---|
| `apps/web/` | Next.js app; Vercel root directory |
| `apps/worker/` | Legacy Supabase job worker (fetch / refresh_views); collect jobs run in Python |
| `backend/server.py` | Entrypoint (`python backend/server.py`) + test re-exports |
| `backend/api/` | HTTP handler and JSON/static response helpers |
| `backend/services/` | Items, archive/trash, import/export, profiles, status, legacy sources |
| `backend/collectors/` | Collector framework: registry, adapters (`gdelt`, `gnews`), gate, store, Python worker |
| `backend/runtime.py` | Paths, env, locks, progress, cancel state |
| `backend/db.py` | Supabase PostgREST/Storage adapter |
| `backend/pw_login.py` | One-time headed login for TikTok/FB sessions |
| `legacy/` | Static mock + live pages, CSS, icons, logo |
| `supabase/migrations/` | Applied schema/RLS: init, jobs, collectors, items lineage, workspaces, shares, invite auth (append-only) |
| `scripts/import_to_supabase.py` | One-time JSON/thumbnail import |
| `scripts/capture_baseline.py` | Parity screenshots of legacy pages |
| `scripts/backup_supabase.py` | Logical PostgREST backup to ignored `data/backups/` |
| `scripts/backfill_record_ids.py` | Fill `items.record_id` from existing item links |
| `scripts/check_health.py` | Deployed health check used by the GitHub workflow |
| `tests/` | Python unittest suite + Node fixture/contract tests |
| `e2e/` | Read-only Playwright variant tests (CI only) |
| `docs/` | DB, architecture, deploy, design, plans, reference, notes (index: `docs/README.md`) |

## 7. Report

End every task with:

1. **Changed** — one line per file/area
2. **Verified** — exact commands and results
3. **Blocked** — owner action needed, if any
4. **Remaining** — anything not done

Do not include status/history in this file; update `docs/README.md` instead.
