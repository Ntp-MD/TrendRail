# Queue per-source detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner expand a Recent jobs row to see each source's status, elapsed time and progress bar, backed by real per-source records persisted during the run.

**Architecture:** The worker passes its job id to the backend fetch endpoint; the backend upserts a `perSource` array into that job's existing JSONB payload as each source starts and finishes. The web data layer exposes the payload, and a client table renders an expandable detail row per job. No schema change.

**Tech Stack:** Python backend and service-role PostgREST adapter, TypeScript worker and Next.js server/client components, existing CSS tokens and i18n, Python/Node fixture tests.

**Spec:** `docs/superpowers/specs/2026-11-19-queue-per-source-design.md`

## Global Constraints

- Work on main in the single working tree; no worktrees or session moves.
- No new dependency, table, column, scheduler, auth or API contract change beyond adding `job_id` to the worker request body.
- Service-role keys stay server/worker-only; never log a secret or cookie.
- Fail closed on identity and workspace scope when reading or patching job data.
- Thai source copy with English mappings; no tables in Markdown files.
- Jobs created before this change have no `perSource` — show an honest empty state, never invented numbers.
- Mockup uses fixtures and never calls Supabase.

## Review Focus

- A job with no per-source data must show an honest "no detail recorded" state, not a fake 0% bar.
- A per-source patch must not clobber other keys in `jobs.payload`.
- A source that errors must be recorded as `error` with a short message, not silently merged into the aggregate error.
- The expanded row must not break cancel/discard actions or keyboard access.
- English mode must translate all new labels; mockup must make zero backend calls.

---

### Task 1: Backend per-source tracking

**Files:**
- Create: `backend/services/job_per_source.py`
- Modify: `backend/api/server.py` (the `/api/fetch` loop near lines 378-423)
- Test: `tests/python/test_job_per_source.py`

**Interfaces:**
- Produces: `set_source(job_id: int, source: str, patch: dict) -> None` in `job_per_source.py`. It reads `jobs.payload` via `db._request("GET", ...)`, upserts an entry keyed by `source` into `payload.perSource`, and writes the full payload back with `db._request("PATCH", f"jobs?id=eq.{job_id}", {"payload": payload})`. Entry shape: `{ source, status, startedAt, finishedAt, done, total, items, error }`. `status` values: `queued | running | done | error | skipped`. `set_source` must no-op when `job_id` is absent or zero.

- [ ] **Step 1: Write the failing tests**

In `tests/python/test_job_per_source.py`, stub `db._request` with an in-memory jobs table seeded with a payload containing `{"q": "SEO"}`. Assert: `set_source(7, "tiktok", {"status": "running", "startedAt": "..."} )` produces `perSource` with that entry while `q` survives; calling again with `status: "done"` updates the same entry without duplicating it; `job_id=0` makes no calls; a source error patch stores a short error string.

- [ ] **Step 2: Run them to verify they fail**

Run: `python -m unittest discover -s tests/python -p 'test_job_per_source.py' -v`
Expected: FAIL because the module is missing.

- [ ] **Step 3: Implement `set_source`**

Use `db._request` only. Merge by reading the current payload first; never overwrite the whole row except the payload field. Keep error text under 500 chars. Do not add a new dependency.

- [ ] **Step 4: Wire the fetch loop**

In `server.py`, accept `job_id` from the request body and call `set_source` with `status="running", startedAt=now_iso()` before each collector call and `status="done"|"error", finishedAt=now_iso(), items=len(items), error=...` after it. For an unimplemented collector use `status="skipped"`. Keep the existing aggregate `errors` and `progress` behavior unchanged. Add a focused test for the loop with a stubbed tracker.

- [ ] **Step 5: Verify and commit**

Run: `python -m unittest discover -s tests/python -p 'test_job_per_source.py' -v && python -m py_compile backend/api/server.py backend/services/job_per_source.py`
Expected: PASS.
Commit only the three named files.

### Task 2: Worker sends job id

**Files:**
- Modify: `apps/worker/src/job-runner.ts:37`
- Modify: `tests/node/worker_jobs.test.cjs`

**Interfaces:**
- Consumes: nothing new.
- Produces: the API request body contains `job_id: <number>` alongside the existing payload and workspace scope.

- [ ] **Step 1: Write the failing test**

Add to `tests/node/worker_jobs.test.cjs`: after `runner.runJob(job(), 1, deps(...))`, assert `requests[0].body.job_id === 7`. Run it and confirm FAIL.

- [ ] **Step 2: Implement**

Add `job_id: job.id` to the request body. Do not change the workspace header or other body keys.

- [ ] **Step 3: Verify and commit**

Run: `node --test tests/node/worker_jobs.test.cjs && npm run typecheck`
Expected: PASS. Commit the two named files.

### Task 3: Expose payload in recent jobs

**Files:**
- Modify: `apps/web/lib/data/jobs.ts:234-259`
- Modify: `tests/node/queue_data.test.cjs`

**Interfaces:**
- Consumes: `jobs.payload` written by Task 1.
- Produces: `RecentJob.payload: { perSource?: Array<{ source: string; status: string; startedAt: string | null; finishedAt: string | null; done?: number; total?: number; items?: number; error?: string | null }> } | null` and `listRecentJobs` selects `payload`.

- [ ] **Step 1: Write the failing test**

In `tests/node/queue_data.test.cjs`, seed a job row with a payload containing `perSource` and assert `listRecentJobs(5)` returns it and that the `jobs` select columns include `payload`. Confirm FAIL.

- [ ] **Step 2: Implement**

Add `payload` to the select list and to the `RecentJob` type. Keep mockup fixtures working by allowing a null payload.

- [ ] **Step 3: Verify and commit**

Run: `node --test tests/node/queue_data.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS. Commit the two named files.

### Task 4: Expandable queue rows

**Files:**
- Create: `apps/web/components/live/queue-jobs.tsx`
- Modify: `apps/web/app/live/(shell)/settings/page.tsx:530-618`
- Modify: `apps/web/public/assets/css/layout.css`
- Modify: `apps/web/lib/i18n.ts`
- Modify: `tests/node/i18n.test.cjs`
- Create: `tests/node/queue_jobs_ui.test.cjs`

**Interfaces:**
- Consumes: `RecentJob[]` from Task 3, `cancelJob`/`discardJob` actions from `settings/actions.ts`, `canCancel`/`canDiscard` from `lib/job-feedback.ts`.
- Produces: `QueueJobs` client component receiving `{ jobs, lang, preview, canManage, cancelAction, discardAction }`, rendering one summary row plus one detail row per job, toggled by a chevron button with `aria-expanded` and `aria-controls`.

- [ ] **Step 1: Write the failing tests**

In `tests/node/queue_jobs_ui.test.cjs`, read the new component source and assert it contains `aria-expanded`, `aria-controls`, `perSource`, a per-source bar element, and an empty-state copy key. In `tests/node/i18n.test.cjs`, assert Thai strings `"ไม่มีข้อมูลแยกตามแหล่งข่าว"` and `"กำลังดำเนินการ"` have English mappings. Confirm RED.

- [ ] **Step 2: Implement the component**

Render source name, status, elapsed time (ticking client-side while running, frozen at `finishedAt - startedAt` when done), and a bar from `done/total` when both exist, otherwise 0% while running and 100% for done/skipped. A job with no `perSource` renders the honest empty state. Keep cancel/discard forms unchanged and reachable by keyboard.

- [ ] **Step 3: Wire the page and styles**

Replace the static table body in `settings/page.tsx` with `<QueueJobs ... />`, passing existing actions. Add scoped CSS in `layout.css` using existing tokens for the detail row, source bar and status tones. Add i18n mappings.

- [ ] **Step 4: Verify**

Run: `node --test tests/node/*.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json && npx biome check apps/web/components/live/queue-jobs.tsx "apps/web/app/live/(shell)/settings/page.tsx" apps/web/lib/i18n.ts`
Expected: PASS.

- [ ] **Step 5: Browser check in both languages**

Use a free-port fixture server and a headless Playwright script from a temp location (`headless=True`, fresh profile, `trendrail-lang` cookie `th`/`en`). Assert a job row expands, the detail row shows source entries or the honest empty state, and no backend calls occur in mockup. Stop the server and restore `apps/web/next-env.d.ts` if rewritten.

- [ ] **Step 6: Commit**

Commit the named files with message `feat: expandable per-source detail in queue`.

## Final verification

Run `npm test`, `npm run typecheck`, `npx tsc --noEmit -p apps/web/tsconfig.json`, and `npm run build`. Confirm `git status` contains only intended changes. Report that historical jobs have no per-source detail until a new run records it.
