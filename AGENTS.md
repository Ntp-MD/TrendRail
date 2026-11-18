# TrendRail — agent instructions

TrendRail is a social intelligence dashboard for collecting and researching content.
Preserve the existing product behavior, workspace isolation, and manual collection model.
Code is the source of truth for current behavior.

## Hard rules

- Work on `main` only. Never create, switch to, or work in a git worktree, and never move the
  session to another directory. Make all changes in the single working tree at the repo root.
  This overrides any workflow that would otherwise isolate work in a branch or worktree.
- Shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) are mounted only in
  `apps/web/app/layout.tsx`. Never add these `<link rel="stylesheet">` tags to a page or route
  layout: React unmounts them on client navigation, leaving a frame with browser-default body
  margin and no flex rules (a full-page layout shift). `tests/node/css_loading.test.cjs` enforces this.

# Must always read

## Before starting work

- Before project work in every new agent session, after a pull, or after switching
  computers, run `node scripts/setup-ruflo.mjs` from the repository root. Do this
  automatically; do not ask the owner to repeat the setup steps.
- The script checks the lockfile-pinned Ruflo dependencies, installs them with
  `npm ci --include=dev` only when missing or mismatched, creates memory only when
  absent, verifies the existing store, and refreshes machine-local MCP settings.
  This authorizes restoring committed dependencies, not adding or upgrading them.
- Never reset memory, use `--force`, bypass host trust, or change existing agent
  routing/provider settings to make the check pass. If it fails, report the exact
  error and resolve safe local setup issues before relying on Ruflo. Missing Node,
  blocked installs, or damaged memory may require owner action; never claim ready
  when the check failed. Host trust and MCP reload/new-thread steps still apply.
- Read `docs/handoff.md` before resuming work from the other computer.

## Project map

- `apps/web/`: Next.js App Router and three deployment variants.
- `backend/`: Python API, legacy services, and collector framework; the Python worker runs
  `collect` jobs locally. `apps/worker/` handles legacy `fetch` and `refresh_views` jobs.
- `legacy/`: static UI still served by the Python API. Keep it unless the owner explicitly
  requests its removal. Both UIs use the same CSS from `apps/web/public/assets/css`, served
  to legacy by the Python API at `/assets/css`; legacy-only selectors live in that shared CSS.
- `supabase/migrations/`: append-only schema history. `data/` and `sessions/` are local,
  ignored runtime data; never commit them or edit generated build output.

## Boundaries

- Keep service-role and AI keys server/worker-only. Never put them in `NEXT_PUBLIC_`, browser code, or committed env files.
- Fail closed on identity, workspace membership, and scope. Prod is the only writable variant; mockup never calls Supabase; live stays retired except `/api/health`.
- Collection is manual-only. Do not add schedulers, sources, dependencies, or change framework/toolchain without owner approval.
- Append migrations; never edit an applied one. No destructive UI or user-data deletion without explicit confirmation.
- Ask the owner before changing schema/RLS, auth, API contracts, deployment, or public exposure.

## Local development

- `npm run dev` or `npm run dev:prod` serves both local entry points on the same origin.
  `http://127.0.0.1:3000/` opens the authenticated production-backed app at `/live`.
  `http://127.0.0.1:3000/mock` opens the fixture-only dashboard at `/mock/live`.
  Local prod uses the root `.env.local`. Writes affect the configured database.
- The combined launcher manages a fixture-only Next.js process on the next loopback
  port. For fixture work without a local prod env, run `npm run dev:mockup` by itself.

## Verification

Run what the change touches, and say so when a check fails or is skipped. Tests live on
fixtures and local adapters — never Supabase. The forced local adapter stays in
`tests/python/test_core.py`.

Pick the checks by what changed:

- Python — `python -m unittest discover -s tests/python`, then `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`.
- Web — `npx tsc --noEmit -p apps/web/tsconfig.json`.
- Worker — `npm run typecheck`.
- A module with Node fixtures — `node --test tests/node/*.test.cjs`.
- Build config or shared types — `npm run build`.
- UI or API — smoke the affected routes and the variants they touch. Use fixtures or
  disposable local data; never write to prod without authorization.
- i18n — when UI or copy changes, check both languages through the language switch.
- Mockup — when a feature is added or removed, update its preview fixture and run `npm run audit:mockup`.
- Docs — confirm the relative links you changed still resolve.

Python Playwright and Chromium are installed. For a browser check, write a separate headless
script in a temporary location and run it as a background process. Use Playwright's bundled
Chromium with `headless=True` and a fresh temporary profile. Never attach to the owner's
browser over CDP, reuse their profile, or open a visible window in their session.

On code changes, run the relevant Biome/Ruff lint and format checks on the files you touched.
CI runs `npm run lint` and `npm run format:check` over the tree. Windows CRLF creates
whole-tree format noise, so check touched files and let Linux CI decide.

Report what changed, the exact checks and their results, any owner action needed, and
whatever is still unfinished.

## Engineering mindset

- Efficiency — make the smallest correct change. Reuse existing modules, tokens, and data before adding new ones.
- Normalization — keep one source of truth per fact. Generate duplicated constants between runtime and SQL from one spec; never hand-maintain parallel lists.
- Performance serving — keep first paint stable. Reserve layout and image boxes, prefer server rendering over client work, and run browser checks headless off the owner's session.
- Clean code — name by purpose, keep one job per function, remove dead paths, and add no speculative abstraction.
- Best practice — follow each ecosystem's conventions and the committed design system. Verify with the project's checks before reporting done.

## Docs

- For Ruflo setup and switching between computers, follow `docs/ruflo.md`.
  Read `docs/handoff.md` when resuming work from another computer. Treat local
  Ruflo memory as machine-specific context; repository code and reviewed docs
  remain authoritative. Ruflo does not override any project rule above.

- Do not write tables in `.md` files. Use prose and lists instead.
- Write all `.md` files in English only.
