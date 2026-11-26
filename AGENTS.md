# TrendRail — agent instructions

## Highest priority rule for feature development and UX/UI

- **Mockup (`http://localhost:3000`)** is the required environment for presenting the full product, previewing the overall UX/UI, and conducting UX/UI audits. Every feature must be available to try with fixed showcase data.
- **Every new feature needs a mockup update.** When proposing a feature, describe the fixture data and interactions that will demonstrate it. Include them when implementing the feature. If the update is deferred, remind the owner in the handoff and identify exactly what still needs to be added.
- **Local Prod (`http://localhost:3001`)** is where features are developed and manually tested with production authentication, configuration, and the same database as `https://trendrail.vercel.app/`. Get owner authorization before testing a write to that database. Keep feature changes local until the owner explicitly approves deployment. This includes pushing to `main`, which triggers deployment.

## Browser tool

`obscura` is the browser tool for headless browsing, screenshots, CDP, MCP, and scraping. Its CLI is on PATH at `%LOCALAPPDATA%\Programs\obscura`.

## Hard rules

- Work on `main` only. Never create, switch to, or work in a git worktree, and never move the session to another directory. Keep all changes in the single working tree at the repo root; this overrides any workflow that isolates work in a branch or worktree.
- Shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) mount only in `apps/web/app/layout.tsx`. Never add these `<link rel="stylesheet">` tags to a page or route layout: React unmounts them on client navigation, leaving a frame with browser-default body margin and no flex rules, a full-page layout shift. `tests/node/css_loading.test.cjs` enforces this.

## Project map

- `apps/web/`: Next.js App Router and three deployment variants.
- `backend/`: Python API, legacy services, and collector framework. The Python worker runs `collect` jobs locally.
- `apps/worker/`: legacy `fetch` and `refresh_views` jobs.
- `legacy/`: static UI still served by the Python API. Keep it unless the owner requests removal. Both UIs use the same CSS from `apps/web/public/assets/css`, served to legacy at `/assets/css`; legacy-only selectors live in that shared CSS.
- `supabase/migrations/`: append-only schema history. `data/` and `sessions/` are local, ignored runtime data; never commit them or edit generated build output.

## Boundaries

Fail closed on identity, workspace membership, and scope. Prod is the only writable variant; mockup never calls Supabase; live stays retired except `/api/health`.

## Local development

Run the fixture mockup and the production-backed app as separate processes:

- `npm run dev:mockup` — fixture dashboard on `http://127.0.0.1:3000/`, no Supabase and no backend calls.
- `npm run dev:prod -- 3001` — authenticated app on `http://127.0.0.1:3001/` using root `.env.local`; writes affect the configured database.

Both can run at once on their own ports. An internal rewrite maps `/` to `/live`; in-app links still point to `/live/*`. There is no `/mock` proxy and no path-based variant.

Supabase Auth must allow `http://localhost:3001/auth/callback`. If the app is opened via `127.0.0.1`, allow `http://127.0.0.1:3001/auth/callback` too — redirect URLs must match exactly. Supabase CLI may be used to integrate SQL for features.

## Verification

Run the checks the change touches and report any failures or skips. Automated tests use only fixtures and local adapters. The forced local adapter stays in `tests/python/test_core.py`.

Pick the checks by what changed:

- Python — `python -m unittest discover -s tests/python`, then `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`.
- Web — `npx tsc --noEmit -p apps/web/tsconfig.json`.
- Worker — `npm run typecheck`.
- Node fixtures — `node --test tests/node/*.test.cjs`.
- Build config or shared types — `npm run build`.
- UI or API — smoke affected routes and variants with fixtures or disposable local data; never write to prod without authorization.
- i18n — check both languages through the language switch.
- Mockup — update the preview fixture and run `npm run audit:mockup`.
- Docs — confirm changed relative links resolve.

Browser checks use `obscura` (on PATH): `obscura fetch <url> --allow-private-network --screenshot <file>`, `--eval`, `--dump`. Use a fresh process; never attach to the owner's browser or profile. Local dev servers need `--allow-private-network`. `obscura scrape ... --format json`, `obscura serve --port 9222`, and `obscura mcp` cover scraping, CDP, and MCP. Clear old PNGs from `screenshots/` before each audit and cite only current-run captures. Keep the Python Playwright e2e suite as-is (`python -m unittest discover -s e2e -v`).

Run Biome/Ruff lint and format on touched files. CI runs `npm run lint` and `npm run format:check`; Windows CRLF creates whole-tree noise, so let Linux CI decide.

Report what changed, the exact checks and results, owner action needed, and what's unfinished.

## Engineering mindset

- Efficiency — make the smallest correct change. Reuse existing modules, tokens, and data before adding new ones.
- Normalization — keep one source of truth per fact. Generate duplicated constants between runtime and SQL from one spec; never hand-maintain parallel lists.
- Performance serving — keep first paint stable. Reserve layout and image boxes, prefer server rendering over client work, and run browser checks headless off the owner's session.
- Clean code — name by purpose, keep one job per function, remove dead paths, and add no speculative abstraction.
- Best practice — follow each ecosystem's conventions and the committed design system. Verify with the project's checks before reporting done.

## Docs

- Repository code and reviewed docs remain authoritative.
- Keep `docs/superpowers/plans/` for features queued for implementation or currently being built. Remove plans and specs when delivery is verified or the feature is shelved. Keep reactivation conditions in the relevant operating guide. Write generated research reports under the ignored `data/reports/` directory.
- Do not write tables in `.md` files. Use prose and lists instead.
- Write all `.md` files in English only.
