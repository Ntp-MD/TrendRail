# Get Started & Feedback Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Get Started sidebar dialog reflect the same live progress as the Overview card, close when a step link is followed, and stop the job toast from reporting success on a job that carries an error.

**Architecture:** The Overview card already receives a `StartProgress` computed by `getStartProgress()`. The dialog is rendered in the shell layout (`GetStartedButton`), which currently renders a `StepList` with no progress and no close hook. Lift the existing count read into the layout so both surfaces share one progress value, pass it into the dialog, and add a navigation callback. The toast fix is a pure change in `job-feedback.ts`. No schema, API, or variant changes.

**Tech Stack:** Next.js App Router server/client components, Node fixture tests via `typescript.transpileModule`, headless Playwright smoke scripts in the OS temp folder.

**Spec:** This plan is the spec; it was derived from observed behavior in the running app on 2026-11-18. No separate design doc.

## Global Constraints

- Work on `main` only. Never create, switch to, or work in a git worktree (project AGENTS.md hard rule).
- Shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) are mounted only in `apps/web/app/layout.tsx`; never add those `<link>` tags to a page or route layout.
- Tests live on fixtures and local adapters — never Supabase. Forced local adapter stays in `tests/python/test_core.py`.
- i18n: any new visible copy needs a Thai source string in `apps/web/lib/i18n.ts` with an English mapping, and both languages checked through the switch.
- Markdown files: English only, prose and lists, no tables.
- Browser checks: headless Chromium, fresh temporary profile, never attach to the owner's browser.
- Verify with `npm test` (Python 121 + Node fixtures), `npm run lint`, `npm run format:check`, `npx tsc --noEmit -p apps/web/tsconfig.json`, and `npm run build`.
- Do not push; `main` is ahead of `origin/main` and the owner pushes.

## Review Focus

- Brand-new workspace (0/5): the dialog shows five numbered rows with action links and no ticks, matching the card.
- Workspace at 4/5 (the observed state): the dialog shows four ticks and hides those four action links, matching the card.
- Completed workspace (5/5): the Overview card is hidden by design, but the topbar `Get started` button still opens the dialog and must show five ticks.
- Clicking a step link inside the dialog: the dialog unmounts and navigation completes; no overlay left covering the destination.
- A job with `status: "done"` and a non-null `error` (worker/collect paths other than the inline collector): the toast reports the error, not success.
- Mockup variant: progress comes from the fixture branch of `getStartProgress` and the dialog works offline.

---

### Task 1: Dialog reflects live progress

**Files:**
- Modify: `apps/web/components/live/get-started.tsx` (StepList, GetStartedButton)
- Modify: `apps/web/app/live/(shell)/layout.tsx` (lift count read, pass progress)
- Test: `tests/node/get_started.test.cjs`

**Interfaces:**
- Consumes: `getStartProgress(hasItems: boolean): Promise<StartProgress>` from `apps/web/lib/get-started.ts`; `getCounts()` from `apps/web/lib/data/counts.ts`; `ZERO_COUNTS` already defined in the layout.
- Produces: `GetStartedButton({ progress }: { progress: StartProgress })`; `StepList` gains an optional `progress?: StartProgress` prop (already present — the dialog just stops omitting it).

- [ ] **Step 1: Write the failing test**

Append to `tests/node/get_started.test.cjs`:

```js
test("dialog button forwards progress into its step list", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/components/live/get-started.tsx"),
    "utf8",
  );
  // Scope to the dialog function: the Overview card already passes progress, so an
  // unscoped match would pass before the fix.
  const dialog = src.slice(src.indexOf("export function GetStartedButton"));
  assert.match(dialog, /GetStartedButton\(\{\s*progress\s*\}/);
  assert.match(dialog, /<StepList\s+progress=\{progress\}/);
});

test("layout passes computed progress to the dialog button and shares the count read", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/app/live/(shell)/layout.tsx"),
    "utf8",
  );
  assert.match(src, /getStartProgress\(counts\.items > 0\)/);
  assert.match(src, /<GetStartedButton progress=\{startProgress\} \/>/);
  assert.match(src, /<ShellSidebar counts=\{counts\}/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/node/get_started.test.cjs`
Expected: FAIL on both new assertions (dialog has no progress prop; layout has no progress call).

- [ ] **Step 3: Lift the count read and compute progress in the layout**

In `apps/web/app/live/(shell)/layout.tsx`:
- Change `ShellSidebar` to accept `counts: Counts` as a prop and use it instead of calling `getCounts()` internally.
- In `LiveLayout`, after the existing `Promise.all([readToast(), getWorkspaceContext()])`, add `const counts = await getCounts().catch(() => ZERO_COUNTS);` and `const startProgress = await getStartProgress(counts.items > 0);`.
- Import `getStartProgress` from `@/lib/get-started`.
- Pass `counts={counts}` to `<ShellSidebar .../>` and `progress={startProgress}` to `<GetStartedButton .../>`.

In `apps/web/components/live/get-started.tsx`:
- Change the signature to `GetStartedButton({ progress }: { progress: StartProgress })`.
- Change the dialog's `<StepList />` to `<StepList progress={progress} />`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/node/get_started.test.cjs`
Expected: PASS (all tests, including the two new ones).

- [ ] **Step 5: Real browser smoke**

Write a temporary headless script in `C:\Users\ITOP\AppData\Local\Temp\opencode\`: log in with `E2E_PROD_EMAIL`/`E2E_PROD_PASSWORD` from `.env.local` (never print values), open `/live`, wait for `.start-card`, read its `.start-count`, open the `Get started` dialog, and assert the dialog's `li.is-done` count equals the card's completed count and that its text shows the same `N/5`. Screenshot both surfaces.

- [ ] **Step 6: Commit**

```bash
git add apps/web/components/live/get-started.tsx apps/web/app/live/'(shell)'/layout.tsx tests/node/get_started.test.cjs
git commit -m "feat: show live progress in the Get Started dialog"
```

---

### Task 2: Dialog closes on step-link navigation

**Files:**
- Modify: `apps/web/components/live/get-started.tsx`
- Test: `tests/node/get_started.test.cjs`

**Interfaces:**
- Consumes: `StepList` and `GetStartedButton` from Task 1.
- Produces: `StepList` gains `onNavigate?: () => void`; each `.start-go` link calls it.

- [ ] **Step 1: Write the failing test**

Append to `tests/node/get_started.test.cjs`:

```js
test("step links close the dialog on navigation", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/components/live/get-started.tsx"),
    "utf8",
  );
  assert.match(src, /onNavigate\?: \(\) => void/);
  assert.match(src, /className="start-go"[\s\S]{0,120}onClick=\{onNavigate\}/);
  const dialog = src.slice(src.indexOf("export function GetStartedButton"));
  assert.match(dialog, /<StepList[\s\S]{0,120}onNavigate=\{\(\) => close\(true\)\}/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/node/get_started.test.cjs`
Expected: FAIL (no `onNavigate` in StepList yet).

- [ ] **Step 3: Wire the close callback**

In `apps/web/components/live/get-started.tsx`:
- Add `onNavigate?: () => void` to `StepList`'s props.
- On each `<Link className="start-go" ...>` add `onClick={onNavigate}`.
- In the dialog's `<StepList>` pass `onNavigate={() => close(true)}`.
- Do not pass `onNavigate` from the Overview card's `<StepList>` — that list unmounts on navigation already.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/node/get_started.test.cjs`
Expected: PASS.

- [ ] **Step 5: Real browser smoke**

Same login flow as Task 1. Open the `Get started` dialog, click the first `.start-go` link, wait for the URL to change to its `href`, and assert `[role="dialog"]` count is 0 and the destination page is visible (not covered by `.loading-overlay`). Screenshot the destination.

- [ ] **Step 6: Commit**

```bash
git add apps/web/components/live/get-started.tsx tests/node/get_started.test.cjs
git commit -m "fix: close Get Started dialog when a step link is followed"
```

---

### Task 3: Job toast surfaces errors on done jobs

**Files:**
- Modify: `apps/web/lib/job-feedback.ts`
- Test: `tests/node/job_feedback.test.cjs`

**Interfaces:**
- Consumes: `jobToast(job: FeedbackJob, lang: Lang): string` (existing pure function).
- Produces: same signature; behavior change only.

- [ ] **Step 1: Write the failing test**

Insert into the existing `test("toast copy reports completion, cancellation and errors", ...)` in `tests/node/job_feedback.test.cjs`, after the `error` status assertion:

```js
assert.match(
  jobToast(job({ status: "done", error: "partial write failed" }), TH),
  /ผิดพลาด · partial write failed/,
);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/node/job_feedback.test.cjs`
Expected: FAIL — a done job returns the success copy.

- [ ] **Step 3: Guard the success branch on a missing error**

In `apps/web/lib/job-feedback.ts`, inside `jobToast`, change the `if (job.status === "done")` branch so it returns the existing error template (`งาน #{id} ผิดพลาด · {error}`) when `job.error` is truthy, before the per-kind success strings. Reuse the same template the `error` status uses; do not add a new i18n key.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/node/job_feedback.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/job-feedback.ts tests/node/job_feedback.test.cjs
git commit -m "fix: report errors carried by done jobs in the toast"
```

---

### Task 4: Refresh the stale feature backlog

**Files:**
- Modify: `docs/feature-backlog.md`
- Test: none (docs only)

**Interfaces:**
- Consumes: none.
- Produces: none.

**Precondition:** The owner has uncommitted edits in `docs/feature-backlog.md` and `docs/core.md`. Confirm those are committed before starting, and edit only the lines named below. New prose must be English (AGENTS.md rule).

- [ ] **Step 1: Mark the shipped features**

In `docs/feature-backlog.md`, under "Stall pending" and "Missing", update these entries to record that they are implemented and exercised end-to-end on 2026-11-18, with a one-line pointer to where they live:
- AI conclusion / summary → Overview summary (`apps/web/app/live/(shell)/page.tsx`).
- Generate content from a collected item → Content ideas (`apps/web/app/live/(shell)/ideas/page.tsx`).
- Content plan F1–F3 → Content plan (`apps/web/app/live/(shell)/plan/page.tsx`).
- SWOT → Overview SWOT action (`apps/web/lib/ai/actions.ts`).

Leave competitor watch, alerts, ad-account results, channel expansion, and lead detect in the pending list — they are genuinely unbuilt and some need owner approval (new schedulers/sources).

- [ ] **Step 2: Verify links resolve**

Confirm every relative path you added exists. Markdown must have no tables and be English only.

- [ ] **Step 3: Commit**

```bash
git add docs/feature-backlog.md
git commit -m "docs: mark shipped AI features in the backlog"
```

---

## Handoff notes

- There **is** a CI workflow at `.github/workflows/ci.yml`. It runs `npm run lint`, `npm run format:check`, Python tests, py_compile, web typecheck, `node --test tests/node/*.test.cjs`, worker typecheck, and build on every push to `main` and every PR. A separate `.github/workflows/health.yml` runs every 30 minutes. No CI work is needed; this corrects an earlier statement.
- `npm test` now runs Python and Node fixtures locally; CI keeps its explicit steps, so no workflow change is required for new `tests/node/*.test.cjs` files — the glob already picks them up.
- After all four tasks, run the full verification block from Global Constraints and a real browser pass through the Get Started flow on `/live` in both TH and EN.
- The repo is on `main`, ahead of `origin/main`; do not push without the owner's explicit instruction.
