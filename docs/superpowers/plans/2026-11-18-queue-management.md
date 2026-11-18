# Queue Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every active job actionable and explain a stale queue when no worker is running.

**Architecture:** Extend the existing cooperative job controls instead of adding a scheduler. Pure helpers decide which action is legal, server actions update the job row with workspace scope, and the Settings table plus shell overlay expose the actions and worker health. The job status enum and schema stay unchanged.

**Tech Stack:** Next 16 App Router, TypeScript, Supabase service-role client, Node fixture tests with `typescript.transpileModule`, React, shared CSS.

**Spec:** `docs/superpowers/specs/2026-11-18-queue-management-design.md`

## Global Constraints

- Collection is manual-only. Do not add a scheduler, background process, or new source.
- Prod is the only writable deployment; mockup must never call Supabase.
- Every job read and write stays scoped to the active workspace or owner user and requires `collect.run`.
- Never delete a job row. Discard sets `status = cancelled` with an `error` note and `finished_at`.
- UI copy uses Thai source strings with English mappings in `lib/i18n.ts`.
- Markdown files stay English with no tables.
- The working tree already contains unrelated uncommitted CLS changes. Stage only the files named in each task; do not commit those CLS files in this plan's commits.

## Review Focus

- A queued `fetch` job with no worker heartbeat: the owner must see Discard and be able to clear it. Test: Task 1 `canDiscard` false when online, true when offline; Task 4 mockup shows the control.
- A `running` job whose lease expired while the worker died: Discard must be available. Test: Task 1 `canDiscard` with past `lease_until`.
- A queued `collect` job with a healthy worker: Cancel must still work and Discard must stay hidden. Test: Task 1 combined case.
- An active job in another workspace: the action must not update it. Test: Task 3 mocked Supabase assertion on the scope filter.
- An English/Thai UI toggle with a stale queue: all new labels must be translated and both languages smoke-tested. Test: Task 4 headless two-language check.

---

### Task 1: Queue action rules

**Files:**
- Modify: `apps/web/lib/job-feedback.ts`
- Test: `tests/node/job_feedback.test.cjs`

**Interfaces:**
- Consumes: existing `FeedbackJob` type and `trTemplate` from `lib/i18n`.
- Produces: `canCancel(job: Pick<FeedbackJob, "kind" | "status">): boolean`; `canDiscard(job: Pick<FeedbackJob, "status" | "lease_until">, workerOnline: boolean, now?: number): boolean`; `FeedbackJob` gains optional `lease_until?: string | null` and `created_at?: string`.

- [ ] **Step 1: Write failing tests for the new rules**

Add to `tests/node/job_feedback.test.cjs`:
- `queued fetch job is cancellable` — `canCancel({kind:"fetch",status:"queued"}) === true`
- `running refresh_views job is cancellable` — `canCancel({kind:"refresh_views",status:"running"}) === true`
- `done job is not actionable` — both helpers return false
- `queued job with offline worker is discardable` — `canDiscard({status:"queued"}, false) === true`
- `queued job with online worker is not discardable` — `canDiscard({status:"queued"}, true) === false`
- `running job with expired lease is discardable` — `canDiscard({status:"running",lease_until:past}, true) === true`

- [ ] **Step 2: Run the test file and confirm it fails**

Run: `node --test tests/node/job_feedback.test.cjs`
Expected: FAIL because `canDiscard` is undefined and `canCancel` still rejects `fetch`.

- [ ] **Step 3: Implement the two helpers in `apps/web/lib/job-feedback.ts`**

`canCancel` allows the four active combinations by status only. `canDiscard` returns true for `queued` when `workerOnline` is false, and for `running` when `lease_until` parses to a time at or before `now`; an absent or invalid lease returns false. Keep `jobStatusLabel`, `jobToast`, and `jobHref` unchanged.

- [ ] **Step 4: Run the test file and confirm it passes**

Run: `node --test tests/node/job_feedback.test.cjs`
Expected: PASS with all new cases.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/job-feedback.ts tests/node/job_feedback.test.cjs
git commit -m "feat: allow managing all active job kinds"
```

---

### Task 2: Queue health signal

**Files:**
- Modify: `apps/web/lib/data/jobs.ts`
- Test: `tests/node/queue_data.test.cjs` (new)

**Interfaces:**
- Consumes: `supabaseAdmin`, `activeWorkspaceId`, `appVariant`, `worker_status.last_seen`.
- Produces: `getQueueHealth(): Promise<{ online: boolean; lastSeen: string | null }>`; `RecentJob` gains `cancel_requested: boolean` and `lease_until: string | null`.

- [ ] **Step 1: Write the failing test**

Create `tests/node/queue_data.test.cjs` using the existing `loadTs` fixture pattern with mocked `@/lib/supabase/server`, `@/lib/workspaces/scoped`, `@/lib/variant`, and `@/lib/mock/fixtures`:
- `getQueueHealth reports offline when last_seen is older than 30 seconds` — assert `{online:false, lastSeen:<value>}`
- `getQueueHealth reports online for a fresh last_seen`
- `listRecentJobs selects cancel_requested and lease_until` — assert the select string contains both fields

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test tests/node/queue_data.test.cjs`
Expected: FAIL because `getQueueHealth` is not exported.

- [ ] **Step 3: Implement in `apps/web/lib/data/jobs.ts`**

Use the same 30-second freshness window already used in `getJob`. Return `{online:false,lastSeen:null}` in mockup. Add both fields to the `RecentJob` type and its select string. Do not change existing query ordering or limits.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test tests/node/queue_data.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/data/jobs.ts tests/node/queue_data.test.cjs
git commit -m "feat: expose worker health for the queue"
```

---

### Task 3: Permission-scoped discard action

**Files:**
- Modify: `apps/web/app/live/(shell)/settings/actions.ts`
- Test: `tests/node/queue_actions.test.cjs` (new)

**Interfaces:**
- Consumes: `assertWritable`, `requireWorkspacePermission("collect.run")`, `writeScope`, `supabaseAdmin`, `flashToast`, `revalidatePath`, `redirect`.
- Produces: `discardJob(form: FormData): Promise<void>`; `cancelJob` and `cancelActiveJob` no longer filter on `kind`.

- [ ] **Step 1: Write the failing test**

Create `tests/node/queue_actions.test.cjs` with mocked server modules. Capture the `update` payload and the chained `eq`/`in` filters.
- `discard marks a queued job cancelled with a stale note` — assert payload has `status:"cancelled"`, a non-empty `error`, and `finished_at`; assert no `delete` call.
- `discard is scoped to the active workspace` — assert an `eq` call with the workspace column and id from `writeScope`.
- `cancel no longer filters by kind` — assert no `eq("kind", ...)` call in `cancelJob`.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test tests/node/queue_actions.test.cjs`
Expected: FAIL because `discardJob` is not exported and the kind filter remains.

- [ ] **Step 3: Implement in `apps/web/app/live/(shell)/settings/actions.ts`**

Remove `.eq("kind","collect")` from both cancel actions. Add `discardJob` following the same structure: `assertWritable`, permission check, id validation, scoped update with `.in("status",["queued","running"])`, `flashToast("Job discarded")`, then redirect to the jobs section. Use the note `stale: no worker heartbeat; discarded by owner`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test tests/node/queue_actions.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/app/live/(shell)/settings/actions.ts" tests/node/queue_actions.test.cjs
git commit -m "feat: add scoped discard action for stale jobs"
```

---

### Task 4: Settings and overlay controls

**Files:**
- Modify: `apps/web/app/live/(shell)/settings/page.tsx`
- Modify: `apps/web/components/live/job-indicator.tsx`
- Modify: `apps/web/lib/i18n.ts`
- Modify: `apps/web/lib/mock/previews.ts`
- Modify: `apps/web/lib/data/jobs.ts` (mockup branch only)
- Test: `tests/node/mockup_contract.test.cjs`

**Interfaces:**
- Consumes: `canCancel`, `canDiscard`, `getQueueHealth`, `discardJob`, `MOCK_QUEUED_JOB`, `MOCK_JOBS`.
- Produces: `MOCK_STALE_JOB` preview fixture with `kind:"fetch"`, `status:"queued"`, `lease_until:null`; a worker-health notice on Settings and the overlay; English keys for Thai source copy.

- [ ] **Step 1: Write the failing contract test update**

In `tests/node/mockup_contract.test.cjs`, assert that `previews.ts` exports `MOCK_STALE_JOB` and that the mockup branch of `listRecentJobs` references it.

- [ ] **Step 2: Run the contract test and confirm it fails**

Run: `node --test tests/node/mockup_contract.test.cjs`
Expected: FAIL because the fixture does not exist.

- [ ] **Step 3: Add the fixture and wire the mockup branch**

Add `MOCK_STALE_JOB` to `apps/web/lib/mock/previews.ts`. In the mockup branch of `listRecentJobs`, return it ahead of `MOCK_QUEUED_JOB` and `MOCK_JOBS`. Do not edit the generated section of `fixtures.ts`.

- [ ] **Step 4: Add i18n keys and UI controls**

Add English mappings for `ไม่มี worker` (worker offline), `เช็กครั้งล่าสุด` (last seen), `ทิ้งงาน` (discard), and `งานนี้รันไม่ได้เพราะไม่มี worker` (cannot run without worker). Settings shows the worker-health notice, Cancel for `canCancel`, Discard for `canDiscard`. The shell overlay shows the same worker hint and Discard control.

- [ ] **Step 5: Run the contract test and full checks**

Run:
```bash
node --test tests/node/*.test.cjs
npx tsc --noEmit -p apps/web/tsconfig.json
npm run audit:mockup
```
Expected: all pass; mockup audit covers 10 routes.

- [ ] **Step 6: Verify both languages in a headless browser**

Run a temporary Playwright script against `/mock/live` with `trendrail-lang=en` and `th`. Assert the worker notice and Discard control render with translated text and no Thai fallback in English.

- [ ] **Step 7: Commit**

```bash
git add "apps/web/app/live/(shell)/settings/page.tsx" apps/web/components/live/job-indicator.tsx apps/web/lib/i18n.ts apps/web/lib/mock/previews.ts apps/web/lib/data/jobs.ts tests/node/mockup_contract.test.cjs
git commit -m "feat: expose queue controls and worker health in the UI"
```
