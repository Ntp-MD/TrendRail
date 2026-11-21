# TrendRail — agent instructions

## Skill selection

Global skills live at `.agents/skills/`. Zed exposes `name` + `description` in the catalog. Load on match; do not bulk-read. Call the `skill` tool with the exact name; `/name` or `@name` for manual use. Most specific match wins; project-local `.agents/skills/` overrides a global skill of the same name. No match, no skill. New or edited skills reach the next thread only. Zed Agent only.

`obscura` is the default browser tool. The CLI is installed at `%LOCALAPPDATA%\Programs\obscura` and is on the user PATH; load the `obscura` skill when the session catalog offers it. Use it for headless browser, screenshot, CDP, MCP, or scraping work.

## Hard rules

- Work on `main` only. Never create, switch to, or work in a git worktree, and never move the
  session to another directory. Make all changes in the single working tree at the repo root.
  This overrides any workflow that would otherwise isolate work in a branch or worktree.
- Shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) are mounted only in
  `apps/web/app/layout.tsx`. Never add these `<link rel="stylesheet">` tags to a page or route
  layout: React unmounts them on client navigation, leaving a frame with browser-default body
  margin and no flex rules (a full-page layout shift). `tests/node/css_loading.test.cjs` enforces this.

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

- Fail closed on identity, workspace membership, and scope. Prod is the only writable variant; mockup never calls Supabase; live stays retired except `/api/health`.

## Local development

- Run the fixture mockup and the production-backed app as two separate local processes.
  `npm run dev:mockup` serves the fixture dashboard on `http://127.0.0.1:3000/` with no
  Supabase and no backend calls. `npm run dev:prod -- 3001` serves the authenticated
  production-backed app on `http://127.0.0.1:3001/` using the root `.env.local`; writes
  affect the configured database. Both can run at the same time, but each needs its own port.
- An internal rewrite maps `/` to `/live`, so each port opens directly on its dashboard.
  In-app links still point to `/live/*`. There is no `/mock` proxy and no path-based variant.
- Supabase Auth must allow `http://localhost:3001/auth/callback` as a redirect URL for prod
  login on port 3001.
- allow supabase cli integrate any sql for feature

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

Obscura is installed on this machine at `%LOCALAPPDATA%\Programs\obscura` and is on the user
PATH. It is the default tool for browser checks. Use `obscura fetch <url> --allow-private-network
--screenshot <file>` for a headless screenshot, `--eval` for DOM assertions, and
`--dump text|markdown|links` for content checks. Run every check with a fresh process and
never attach to the owner's browser, reuse their profile, or open a visible window in their
session. Local dev servers need `--allow-private-network`. The installed release is the
rendering, non-stealth build; `--stealth` requires the stealth archive or a stealth source build.

Clear previous audit evidence before every new audit or screenshot pass: delete the PNGs in
`screenshots/` and any other screenshot output directory first, and cite only screenshots
captured in the current run. `npm run audit:mockup` also clears its own output directory
automatically. The screenshot tree is gitignored, so clearing it never touches tracked files.

Keep the Python Playwright e2e suite as-is: `python -m unittest discover -s e2e -v` still uses
bundled Chromium in a fresh context. Obscura is also the general-purpose browser tool for
scraping and CI: `obscura scrape ... --format json` for parallel extraction,
`obscura serve --port 9222` for CDP with Playwright or Puppeteer, and `obscura mcp` for MCP
browser tools. Load the `obscura` skill when the session catalog offers it; otherwise use the CLI directly.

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

- Repository code and reviewed docs remain authoritative.

- Keep `docs/superpowers/plans/` for features queued for implementation or currently being built. Remove plans and specs when delivery is verified or the feature is shelved. Keep any reactivation conditions in the relevant operating guide. Write generated research reports under the ignored `data/reports/` directory.
- Do not write tables in `.md` files. Use prose and lists instead.
- Write all `.md` files in English only.
