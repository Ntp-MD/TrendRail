# TrendRail — Agent Instructions

## 1. Non-Negotiable Rules & Boundaries

- **Single working tree on `main`:** Work on `main` only. Never create, switch to, or work in a git worktree, and never move the session to another directory. Keep all changes in the repo root; this overrides any workflow that isolates work in branches or worktrees.
- **No unauthorized production writes:** Never write to the production database without explicit owner authorization.
- **No unauthorized deployments:** Keep all feature changes local until the owner explicitly approves deployment, including pushing to `main` (which triggers deployment).
- **Fail closed:** Always fail closed on identity, workspace membership, and scope.
- **Variant boundaries:** Prod is the only writable variant. Mockup never calls Supabase or the backend. Live stays retired except `/api/health`.

## 2. Environments & Feature Workflow

Run Mockup and Local Prod as separate processes on their own ports—both can run at once. An internal rewrite maps `/` to `/live`, while in-app links still point to `/live/*`. There is no `/mock` proxy and no path-based variant.

- **Mockup (`http://localhost:3000` / `http://127.0.0.1:3000`):** Run via `npm run dev:mockup`. Required for presenting the full product, previewing UX/UI, and conducting UX/UI audits. Uses fixed showcase data with no Supabase or backend calls. Controls may switch between predefined states; disable controls that would trigger real operations.
- **Mockup update rule:** Every new feature requires a mockup update. Describe the fixture data and interactions when proposing a feature, and include them during implementation. If deferred, explicitly state what is still missing in the handoff.
- **Local Prod (`http://localhost:3001` / `http://127.0.0.1:3001`):** Run via `npm run dev:prod -- 3001`. Uses root `.env.local`, production authentication, and the same database as `https://trendrail.vercel.app/`. Use this for development and manual testing, with owner approval before any DB write.
- **Supabase setup:** Supabase Auth redirect URLs must match the exact host—allow `http://localhost:3001/auth/callback` and, if accessed by IP, `http://127.0.0.1:3001/auth/callback`. Supabase CLI may be used to integrate SQL for features.

**Feature sequence, in order:**

1. Implement on `main` in one local change that includes the mockup fixture and page selector plus tests. Fixture updates belong to the feature change, not a later sync.
2. Review in the mockup on port 3000; run `npm run audit:mockup` and check both languages.
3. Verify in local prod on port 3001 with read-only checks first; get owner approval before any database write.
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

## 6. Browser Automation (`obscura`)

Use `obscura` (on PATH at `%LOCALAPPDATA%\Programs\obscura`) for headless browsing, screenshots, scraping, CDP, and MCP.

- **Isolation:** Always run in a fresh headless process; never attach to the owner's browser or profile.
- **Common commands:**
  - Fetch/inspect: `obscura fetch <url> --allow-private-network --screenshot <file>` (supports `--eval` and `--dump`; `--allow-private-network` is required for local dev servers).
  - Scraping: `obscura scrape ... --format json`.
  - CDP / MCP: `obscura serve --port 9222` and `obscura mcp`.
- **Screenshot hygiene:** Clear old PNGs from `screenshots/` before each audit and cite only current-run captures.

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

## 9. Multi-Agent Team Protocol

This section applies to the autonomous team working in this repository. Application source changes only travel through the pipeline below. `.team/` is git-ignored and holds the handoff record; chat carries file paths and one-sentence actions, not plans or code dumps.

### Roles and routing

- `tech_lead` (Codex `gpt-6.2-sol`, high): architect and orchestrator. Writes the spec, dispatches work, accepts or rejects the result, and owns the final report to the owner.
- `core_dev` (Codex `gpt-6.1-terra`, high): backend, logic, data paths, and tests.
- `ui_dev` (Antigravity `gemini-4-hydrogen`, high): frontend, CSS, mockup fixtures, and visual QA.
- `qa_reviewer` (OpenCode `opencode-go/deepseek-v4.1-flash`, high): gatekeeper. Reviews the diff against the spec and runs the verification commands. Does not edit application source.
- `scout` (Antigravity `gemini-3.8-flash`, medium): optional read-only codebase search and documentation lookup.

`qa_reviewer` uses a different vendor from both implementers by design. Do not collapse the reviewer role into an implementer.

### Detected stack

Next.js App Router with React and TypeScript in `apps/web`, a TypeScript worker in `apps/worker`, a Python backend and test suite, Supabase migrations, Biome for the web workspace, and Ruff for Python. Node 22.x. The repository is a single git worktree on `main`; Section 1 boundaries still apply.

### Verification commands

Section 7 remains authoritative for what to run. The team gate uses these exact commands:

- Preflight: `npm run preflight`
- Lint: `npm run lint`
- Format check: `npm run format:check`
- Typecheck (web): `npx tsc --noEmit -p apps/web/tsconfig.json`
- Typecheck (worker): `npm run typecheck`
- Python tests: `python -m unittest discover -s tests/python`
- Python compile: `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`
- Node fixture tests: `node --test tests/node/*.test.cjs`
- Build: `npm run build -w apps/web`, `npm run build -w apps/worker`, or `npm run build` for both
- Mockup audit: `npm run audit:mockup`
- Paths in commands: write them with forward slashes and quote any path containing parentheses, e.g. `npx biome check "apps/web/app/live/(shell)/items/refresh-action.ts"`. A Windows backslash path carried through a JSON or agent layer can lose the character after `\c` or `\r`, and cmd then runs `ollect` or `efresh-action.ts` as a command.

Run only the checks the change touches and report each command with its result. Never claim a check passed without the output.

### Strict pipeline

`tech_lead` -> (`core_dev` and/or `ui_dev`) -> `qa_reviewer` -> `tech_lead`

- `tech_lead` writes `.team/01_spec.md` with scope, non-goals, acceptance checks, and the files expected to change before dispatching.
- Each implementer writes `.team/02_build.md` with changed files, decisions, commands run, and results.
- `qa_reviewer` writes `.team/03_review.md` with a PASS or FAIL verdict, findings, and required fixes.
- `tech_lead` accepts the result and reports to the owner, or sends the same implementer a fix task.

### File-based handoff

Use `.team/` files instead of long chat relays. Keep the stage files current:

- `.team/01_spec.md`: approved scope, non-goals, acceptance checks, file list.
- `.team/02_build.md`: implementer report for the current attempt.
- `.team/03_review.md`: reviewer verdict and findings.
- `.team/04_escalation.md`: blocker, evidence, and the decision needed from the human.
- `.team/status.json`: machine-readable state.

A handoff message carries only the file path and one sentence of action.

### Loop guard

- `max_retries` is 2 and lives in `.team/status.json`.
- On a FAIL verdict, increment `retry_count`, set `stage` to `FIX`, and send the same implementer the fix task named in `.team/03_review.md`.
- If `retry_count >= 2`, STOP immediately. Set `stage` to `ESCALATED`, set `current_owner` to `human`, write `.team/04_escalation.md` with the blocker and evidence, and hand off to the human. Do not attempt a third fix.

### Strict scope

Keep the smallest diff that satisfies `.team/01_spec.md`. No unrelated refactors, formatting sweeps, dependency upgrades, renames, or speculative abstractions. New scope found mid-task goes into `.team/04_escalation.md` and waits for approval; it does not enter the current diff.

### Every agent turn

1. Read `.team/status.json` and the file named by `NEXT_ACTION`.
2. Do only the assigned step.
3. Update `.team/status.json`: `task_id`, `stage`, `current_owner`, `next_owner`, `retry_count`, `blockers`.
4. End with exactly these two lines:

```text
HANDOFF_TO: <agent_id | human>
NEXT_ACTION: <1-sentence instruction referencing exact .team/ file>
```

Agent ids: `tech_lead`, `core_dev`, `ui_dev`, `qa_reviewer`, `scout`, `human`.
Stages: `IDLE`, `SPEC`, `BUILD`, `REVIEW`, `FIX`, `DONE`, `ESCALATED`.

### Driver

OpenBot does not watch files. The current owner starts the next stage by messaging `next_owner` with the exact file path. If no turn is running, the human or a routine resumes from `.team/status.json`.

### Progress board

Run `.team/board/start-board.cmd` once, then open `http://127.0.0.1:8787`. The board is local and read-only: it reads `.team/status.json` and the handoff files every 5 seconds and never writes to the repository or to OpenBot. Model changes stay in the OpenBot agent settings; the board only shows the model recorded at bootstrap in `.team/board/agents.json`.
