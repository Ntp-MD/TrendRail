# TrendRail — Agent Instructions

## 1. Non-Negotiable Rules & Boundaries

- **Production runs on Vercel and Supabase only.** Apply this constraint from feature ideation through design, implementation, and acceptance. All TrendRail compute, background work, scheduling, queues, and persistent state must run on these two platforms. External data sources and model APIs may supply inputs or answers. Never require a local PC, open browser, self-hosted worker, VPS, or third-party job runner to keep a feature operating. If a capability cannot fit, redesign or defer it.
- For every new or migrated capability, identify where its work runs and where its state lives. Verify the production path with all local services and legacy workers stopped before marking it operational. Local Prod and Mockup remain development and verification tools. Existing host-dependent paths are migration debt and must not become dependencies of new work.

- **Single working tree on `main`:** Work on `main` only. Never create, switch to, or work in a git worktree, and never move the session to another directory. Keep all changes in the repo root; this overrides any workflow that isolates work in branches or worktrees.
- **No unauthorized production writes:** Never write to the production database without explicit owner authorization.
- **No unauthorized deployments:** Keep all feature changes local until the owner explicitly approves deployment, including pushing to `main` (which triggers deployment).
- **Fail closed:** Always fail closed on identity, workspace membership, and scope.
- **Variant boundaries:** Prod is the only writable variant. Mockup never calls Supabase or the backend. Live stays retired except `/api/health`.

## 2. Environments & Feature Workflow

Run Mockup and Local Prod as separate processes on their own ports—both can run at once. An internal rewrite maps `/` to `/live`, while in-app links still point to `/live/*`. There is no `/mock` proxy and no path-based variant.

- **Local Prod (`http://localhost:3001` / `http://127.0.0.1:3001`):** Run via `npm run dev:prod -- 3001`. Always verify here first. Uses root `.env.local`, production authentication, and the same database as `https://trendrail.vercel.app/`. Use for development and verification with read-only checks first, and get owner approval before any DB write.
- **Mockup (`http://localhost:3000` / `http://127.0.0.1:3000`):** Run via `npm run dev:mockup`. Uses fixed showcase data with no Supabase or backend calls to illustrate concepts and preview states or data that do not exist in the real DB yet, plus UX/UI audits. Controls may switch between predefined states; disable controls that would trigger real operations.
- **Mockup update rule:** Every new feature requires a mockup update. Describe the fixture data and interactions when proposing a feature, and include them during implementation. If deferred, explicitly state what is still missing in the handoff.
- **Supabase setup:** Supabase Auth redirect URLs must match the exact host—allow `http://localhost:3001/auth/callback` and, if accessed by IP, `http://127.0.0.1:3001/auth/callback`. Supabase CLI may be used to integrate SQL for features.

**Feature sequence, in order:**

1. Implement on `main` in one local change that includes the mockup fixture and page selector plus tests. Fixture updates belong to the feature change, not a later sync.
2. Verify in local prod on port 3001 first, using read-only checks first; get owner approval before any database write.
3. Review in the mockup on port 3000 to verify states/data not yet in the real DB and UX/UI behavior; run `npm run audit:mockup` and check both languages.
4. Run the checks in section 7 for everything the change touches.
5. Show the diff and check results to the owner and wait for explicit approval to push. No CI or Vercel gate enforces this; a push to `main` deploys prod and mockup immediately.
6. After the push, run `python scripts/check_health.py` and smoke-test the affected routes in both deployed variants.

## 3. Product & UX Design Principles

Design for busy SMB owners and small teams with little time to gather business information. Judge every feature by how much work it saves them on a specific question.

- **Start with the owner's question:** Frame flows around how an owner asks it (e.g., “Which nearby lunch offers cost less than ours?”). Use plain business terms in headings, filters, and buttons.
- **Minimize input:** Reuse confirmed workspace details and selected records. Ask for input only when it changes the result, and keep advanced settings on demand.
- **Lead with evidence:** Show the supported answer first, with source, date, and limitations easy to find. When evidence is missing, state what is still unknown.
- **Mockup review walkthrough:** Trace one realistic question from the first screen to the final result. Verify that a first-time owner can find where to start, understand the answer, and check its source without coaching. Flag repeated entry, unexplained terms, and choices the owner has no basis to make.

## 4. UI, HTML & CSS Architecture

Enforced by `tests/node/css_loading.test.cjs` and `tests/node/html_css_architecture.test.cjs`.

- **Global stylesheet mounting:** Mount shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) only in `apps/web/app/layout.tsx`. Never add these `<link rel="stylesheet">` tags to a page or route layout—React unmounts them during client navigation, causing default body margins, missing flex rules, and full-page layout shifts.
- **Strict cascade layers:** Follow `@layer reset, components, layout, scoped;` (declared in `base.css`):
  - Shared semantic classes live in `component.css`.
  - Shell and layout classes live in `layout.css`.
  - Subsystem-shared classes live in their subsystem stylesheet.
  - Route-specific or single-component rules live inside `@layer scoped` in their own stylesheet.
- **Forbidden CSS patterns:** Never redefine a shared semantic class as a top-level selector inside a scoped stylesheet. Never use `!important`. Never hardcode numeric `z-index` values (use `--z-layer-*`). Never write static layout or spacing inline styles (`style={{...}}` or `style="..."`).
- **Parent-owned spacing:** Parents control child spacing via `display: flex` (`flex-direction: row | column`) or `grid` with `gap` using `--gap-*` / `--space-*` tokens. Never push siblings apart with outer child margins or rely on UA margins (`base.css` resets block margins). Reuse shared primitives: `.stack`, `.cluster`, `.action-row`, `.field-stack`, `.fieldset-stack`, `.card`, `.card-section`.
- **Symmetric padding only:** Never apply padding to only 1 side or 3 sides—avoid single-side properties (`padding-top`, `padding-right`, `padding-bottom`, `padding-left`, `padding-block-start/end`, `padding-inline-start/end`), 3-value shorthand (`padding: <top> <x> <bottom>`), or 4-value shorthand that pads only 1 or 3 sides. Keep padding symmetric: uniform on all 4 sides (`padding: <token>`) or paired by axis (`padding: <y> <x>`, `padding-block`, `padding-inline`). Use parent `gap` rather than one-sided padding to separate elements.
- **Semantic HTML in TSX:** Preserve `<header>`, `<main>`, `<nav>`, `<section>`, `<article>`, `<aside>`, an unbroken `h1` → `h2` → `h3` → `h4` heading hierarchy, and an explicit `type=` attribute on every `<button>`.

## 5. Project Map

- `apps/web/`: Next.js App Router and the three deployment variants.
- `backend/`: Python API, legacy services, and collector framework (Python worker runs `collect` jobs locally).
- `apps/worker/`: Legacy `fetch` and `refresh_views` jobs.
- `supabase/migrations/`: Append-only schema history.
- `data/` and `sessions/`: Local, ignored runtime data. Never commit them or edit generated build output.

## 7. Verification & Handoff

Run only the checks touched by your change and report any failures or skips. Automated tests must use fixtures and local adapters only (keep the forced local adapter in `tests/python/test_core.py`). Keep the Python Playwright e2e suite as-is (`python -m unittest discover -s e2e -v`).

- **Python:** `python -m unittest discover -s tests/python`, then `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`.
- **Web:** `npx tsc --noEmit -p apps/web/tsconfig.json`.
- **Worker:** `npm run typecheck`.
- **Node fixtures:** `node --test tests/node/*.test.cjs`.
- **Build config or shared types:** `npm run build`.
- **UI or API:** Smoke-test affected routes and variants with fixtures or disposable local data (never write to prod without approval).
- **i18n:** Verify both languages using the language switch.
- **Mockup:** Update preview fixtures and run `npm run audit:mockup`.
- **Docs:** Confirm modified relative links resolve.
- **Lint & format:** Run Biome/Ruff on touched files only to avoid whole-tree Windows CRLF noise.

**Handoff report must include:** what changed, exact checks run with results, owner actions needed, and anything left unfinished (including deferred mockup updates).

## 8. Engineering & Documentation Standards

- **Efficiency:** Make the smallest correct change. Reuse existing modules, tokens, and data before adding new ones.
- **Normalization:** Maintain one source of truth per fact. Generate duplicated runtime/SQL constants from a single spec; never hand-maintain parallel lists.
- **Performance:** Keep first paint stable by reserving layout and image boxes, preferring server rendering over client work, and running browser checks headless off the owner's session.
- **Clean code:** Name by purpose, keep one job per function, remove dead paths, and avoid speculative abstraction.
- **Best practice:** Follow each ecosystem's conventions and the committed design system; verify with project checks before reporting done.
- **Documentation rules:**
  - Repository code and reviewed docs are authoritative.
  - Use `docs/superpowers/plans/` only for queued or in-progress features; remove plans and specs once verified or shelved, keeping reactivation conditions in the relevant operating guide.
  - Write generated research reports to the ignored `data/reports/` directory.
  - Never use tables in `.md` files—use prose and lists only.
  - Write all `.md` files in English only.

## Shared Board Sync

See `.board/PROTOCOL.md` in COMPANY_ROOT (`C:/Users/ITOP/Desktop/MOD@ITOPPLUS/Mod-Space/company-office`) for the office protocol.
Product codes using this repo: TR (TrendRail).
Every log entry starts with `Project:` using the code from the task's pre-flight line.
Log `[IMPACT: OFFICE]` for any change to UI labels, prices, limits, or user-visible behavior.
Log `[IMPACT: DEV]` for any request that needs a code change.
