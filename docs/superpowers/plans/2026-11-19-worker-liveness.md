# Worker Liveness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show whether each worker is alive and actually claiming jobs, instead of relying on one shared heartbeat timestamp.

**Architecture:** Append a migration that gives the Python collector its own `worker_status` row; make both workers write distinct rows; replace the single aggregate read with per-worker liveness plus a workspace-scoped "last claimed job" signal; surface both in Settings and `/api/health` while keeping the existing `worker.online` boolean contract for the job chip and CI.

**Tech Stack:** Next.js App Router, TypeScript, PostgREST through Supabase service-role (server only), Python collector, append-only SQL migration, Node test harness with a scripted DB mock.

**Spec:** `docs/superpowers/specs/2026-11-19-worker-liveness.md`

## Global Constraints

- Work on `main` only; never create a worktree or move the session to another directory.
- Append migrations; never edit an applied migration. The new migration needs owner approval before it is applied, because it changes schema.
- Ask the owner before changing schema, RLS, auth, API contracts, deployment, or public exposure.
- Service-role keys stay server/worker-only; never in `NEXT_PUBLIC_` or browser code.
- Fail closed on identity, workspace membership, and scope; the progress query must be workspace scoped exactly like `getActiveJob`.
- Collection stays manual-only: no schedulers, timers, or auto-collection.
- Mockup never calls Supabase; live stays retired except `/api/health`.
- Node worker polls every `WORKER_POLL_MS ?? 3000` ms, Python every `WORKER_POLL_MS ?? 2000` ms; UI freshness is `WORKER_FRESH_MS = 30_000`; health stale window is `WORKER_STALE_MS = 5 * 60 * 1000`.
- All `.md` files in English; no tables in `.md` files.
- Verification after each task: `node --test tests/node/*.test.cjs`, `npx tsc --noEmit -p apps/web/tsconfig.json`, `npm run typecheck`, `python -m unittest discover -s tests/python`, `npm run build` when shared types change, UI smoke plus both languages when copy changes.

## Review Focus

- One worker's fresh ping masking the other's death: both rows must be evaluated independently, with an explicit test for node-fresh/python-stale.
- Missing `worker_status` row id 2 in an older database: the migration adds it, and a missing row must read as offline rather than throwing.
- Heartbeat alive but no work happening: the progress signal must come from a job with a non-null `started_at`, not from `created_at`.
- Cross-workspace leakage in the progress query: the test must assert a different workspace's job is ignored.
- Missing English translation for new Thai copy: the i18n test must assert an `EN` mapping for every new string, and the browser check must switch to English.

---

### Task 1: Append the second heartbeat row

**Files:**
- Create: `supabase/migrations/20261119000000_worker_heartbeats.sql`
- Create: `tests/node/worker_heartbeat_migration.test.cjs`

**Interfaces:**
- Produces: `worker_status` rows `id = 1` (`note = 'node'`) and `id = 2` (`note = 'python'`) available to both workers and all readers.

- [ ] **Step 1: Write the failing static SQL test**

In `tests/node/worker_heartbeat_migration.test.cjs`, read the migration file and assert: it contains `insert into public.worker_status (id, last_seen, note)`, contains both `values (1, ...` and `values (2, ...`, uses `on conflict (id) do update`, and does not match `/drop\s+table|delete\s+from|truncate/i`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/worker_heartbeat_migration.test.cjs`
Expected: FAIL because the migration file does not exist.

- [ ] **Step 3: Write the migration**

SQL, append-only: insert rows `(1, now(), 'node')` and `(2, now(), 'python')` into `public.worker_status` with `on conflict (id) do update set note = excluded.note`. Do not alter or drop any existing object. `worker_status` already has RLS enabled from `20261111000000_jobs.sql`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/worker_heartbeat_migration.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261119000000_worker_heartbeats.sql tests/node/worker_heartbeat_migration.test.cjs
git commit -m "feat: add per-worker heartbeat rows migration"
```

### Task 2: Make each worker write its own row

**Files:**
- Modify: `apps/worker/src/index.ts:44-54`
- Modify: `backend/collectors/worker.py:97-104`
- Modify: `tests/node/worker_heartbeat_migration.test.cjs`

**Interfaces:**
- Consumes: rows `id = 1` and `id = 2` from Task 1.
- Produces: Node writes `id: 1, note: "node"`; Python writes `"id": 2, "note": "python"`.

- [ ] **Step 1: Add the failing source guard test**

Append to `tests/node/worker_heartbeat_migration.test.cjs`: read `apps/worker/src/index.ts` and assert it matches `/id:\s*1/` and `/note:\s*"node"/`; read `backend/collectors/worker.py` and assert it matches `/"id":\s*2/` and `/"note":\s*"python"/`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/worker_heartbeat_migration.test.cjs`
Expected: FAIL on the Python assertion because both workers currently write id 1.

- [ ] **Step 3: Change the two heartbeat bodies**

In `apps/worker/src/index.ts`, set the heartbeat payload to `{ id: 1, last_seen: new Date().toISOString(), note: "node" }`. In `backend/collectors/worker.py`, set it to `{"id": 2, "last_seen": _now(), "note": "python"}`. Keep the existing `Prefer: resolution=merge-duplicates` / `prefer` upsert behavior and leave poll loops untouched.

- [ ] **Step 4: Run the guard and the real checks**

Run: `node --test tests/node/worker_heartbeat_migration.test.cjs && npm run typecheck && python -m py_compile backend/collectors/worker.py`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker/src/index.ts backend/collectors/worker.py tests/node/worker_heartbeat_migration.test.cjs
git commit -m "feat: split worker heartbeats by worker"
```

### Task 3: Per-worker liveness and job-progress data layer

**Files:**
- Modify: `apps/web/lib/data/jobs.ts:66-118`
- Modify: `tests/node/queue_data.test.cjs`

**Interfaces:**
- Consumes: both heartbeat rows and the `jobs` table from Tasks 1-2.
- Produces: exported `WorkerId = 1 | 2`, `WorkerLiveness { id, name: "node" | "python", lastSeen, online }`, `WorkerProgress { lastJobId, lastJobKind, lastJobAt, lastJobStatus }`, `QueueHealth { workers: WorkerLiveness[], online, lastSeen, progress }`, pure `deriveQueueHealth(rows, progress, now)`, and async `getWorkerProgress()`. `getQueueHealth()` changes its return type to `QueueHealth`. `getJob()` keeps `worker: { lastSeen, online }` unchanged.

- [ ] **Step 1: Extend the fixture harness**

In `tests/node/queue_data.test.cjs`, replace `state.lastSeen` with `state.heartbeats` (array of `{ id, last_seen, note }`) and make `maybeSingle()` on `worker_status` return the matching row for the active `.eq("id", ...)` filter; add `state.progressJobs` for the `jobs` query used by `getWorkerProgress`. Keep all existing tests passing.

- [ ] **Step 2: Write the failing liveness tests**

Add tests to `tests/node/queue_data.test.cjs`:
- `deriveQueueHealth` with node `11:59:50Z` and python `2026-11-18T15:27:00Z` at `now = 2026-11-19T12:00:00Z` yields `[["node", true], ["python", false]]` and aggregate `online === true`.
- A missing row yields `online === false` and `lastSeen === null`, no throw.
- `getQueueHealth()` reads both rows and returns `workers.length === 2`.
- Mockup variant returns both workers offline, empty progress, and zero Supabase calls.

- [ ] **Step 3: Write the failing progress tests**

Add tests:
- `getWorkerProgress()` returns the job with the newest non-null `started_at` among `done`, `error`, `running`, with `id`, `kind`, `status`, `started_at`.
- A job whose `start` is null is ignored.
- A job in a different workspace is ignored when `state.workspaceId` is set.

- [ ] **Step 4: Run tests to verify they fail**

Run: `node --test tests/node/queue_data.test.cjs`
Expected: FAIL on missing exports.

- [ ] **Step 5: Implement the data layer**

In `apps/web/lib/data/jobs.ts`: keep `WORKER_FRESH_MS = 30_000` and `isWorkerOnline`; add `deriveQueueHealth` mapping rows 1 and 2 to fixed names, with `online = lastSeen fresh`, aggregate `online = workers.some(w => w.online)`, and `lastSeen =` newest timestamp. Add `getWorkerProgress()` using `.select("id,kind,status,started_at")`, `.in("status", ["done", "error", "running"])`, `.order("started_at", { ascending: false })`, `.limit(1)`, `.maybeSingle()`, scoped by `workspace_id` when present else `user_id` from `SUPABASE_USER_ID`, exactly as `getActiveJob`. Change `getQueueHealth()` to read all rows with `.select("id,last_seen,note")` and return `deriveQueueHealth(rows, progress, Date.now())`. Make `getJob()` read all rows and pass the aggregate into its unchanged `worker` field.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `node --test tests/node/queue_data.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/lib/data/jobs.ts tests/node/queue_data.test.cjs
git commit -m "feat: per-worker liveness and job progress data"
```

### Task 4: Health endpoint reports both workers

**Files:**
- Modify: `apps/web/app/api/health/route.ts:19-33`
- Create: `tests/node/worker_health_route.test.cjs`

**Interfaces:**
- Consumes: `deriveQueueHealth`, `getWorkerProgress`, `QueueHealth` from Task 3.
- Produces: JSON keeps `worker: { lastSeen, stale }` for `scripts/check_health.py`, and adds `workers` (per-worker array) and `progress`.

- [ ] **Step 1: Write the failing route test**

In `tests/node/worker_health_route.test.cjs`, reuse the `loadTs` pattern from `queue_data.test.cjs` with mocks for `@/lib/data/items`, `@/lib/supabase/server`, `@/lib/variant`, and `@/lib/workspaces/scoped`. Call `GET()` with two heartbeat rows where node is fresh and python is stale. Assert: `data.ok === true`, `data.worker.lastSeen` is the newest timestamp, `data.worker.stale === false`, `data.workers` has two entries with `name` `node` and `python`, and `data.progress.lastJobId` is the scoped job id.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/worker_health_route.test.cjs`
Expected: FAIL because `workers` and `progress` are absent.

- [ ] **Step 3: Implement the route**

Read all `worker_status` rows with `.select("id,last_seen,note")`, call `deriveQueueHealth` and `getWorkerProgress`, return `{ ok: true, items, worker: { lastSeen: health.lastSeen, stale: !health.lastSeen || Date.now() - Date.parse(health.lastSeen) > WORKER_STALE_MS }, workers: health.workers, progress: health.progress }`. Keep `WORKER_STALE_MS = 5 * 60 * 1000` and the `x-request-id` / `Cache-Control` headers unchanged. Keep the mockup branch (`worker: null`) as-is.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/worker_health_route.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/api/health/route.ts tests/node/worker_health_route.test.cjs
git commit -m "feat: health endpoint reports each worker and last claimed job"
```

### Task 5: Settings UI and translations

**Files:**
- Modify: `apps/web/app/live/(shell)/settings/page.tsx:147-170,515-539`
- Modify: `apps/web/lib/i18n.ts`
- Modify: `tests/node/i18n.test.cjs`

**Interfaces:**
- Consumes: `QueueHealth` from Task 3.
- Produces: a per-worker status block and a last-claimed-job line in the Recent jobs card; Thai source strings with English mappings.

- [ ] **Step 1: Write the failing i18n test**

Add to `tests/node/i18n.test.cjs`: for every new Thai string `"สถานะ worker"`, `"ออนไลน์"`, `"ออฟไลน์"`, `"งานล่าสุดที่ worker รับไป"`, `"ยังไม่มีงานที่ worker รับไป"`, assert `Object.hasOwn(i18n.EN, s)` and `i18n.tr("en", s) !== s`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/i18n.test.cjs`
Expected: FAIL on the first new string.

- [ ] **Step 3: Add the translations**

In `apps/web/lib/i18n.ts`, add English mappings under the existing worker-copy group near line 412. Thai strings are the source keys.

- [ ] **Step 4: Render the new Settings block**

In `apps/web/app/live/(shell)/settings/page.tsx`, keep the fallback `{ online: false, lastSeen: null, workers: [], progress: { lastJobId: null, ... } }`. Replace the single `queueHealth.online` note with one line per `queueHealth.workers` showing `node`/`python`, the translated online/offline label, and `lastSeenLabel`; keep `canDiscard(job, queueHealth.online)` unchanged. Add a second note from `queueHealth.progress`: when `lastJobId` is null show `"ยังไม่มีงานที่ worker รับไป"`, otherwise render the id, status, and `lastJobAt` as separate nodes so no interpolation template is needed. Render copy through `T`.

- [ ] **Step 5: Run the checks**

Run: `node --test tests/node/*.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json && npx biome check apps/web/app/live/'(shell)'/settings/page.tsx apps/web/lib/i18n.ts`
Expected: PASS.

- [ ] **Step 6: Browser check in both languages**

Start `npm run dev:mockup` in the background and run a separate headless Playwright script from a temporary location with `headless=True` and a fresh profile. Set cookie `trendrail-lang` to `th` and then `en`, open `/live/settings`, and assert the Recent jobs card shows both worker names and the no-progress copy in each language. Stop the server and restore `apps/web/next-env.d.ts` if the dev server rewrote it.

- [ ] **Step 7: Commit**

```bash
git add apps/web/app/live/'(shell)'/settings/page.tsx apps/web/lib/i18n.ts tests/node/i18n.test.cjs
git commit -m "feat: show per-worker status and last claimed job in settings"
```

## Final verification

Run `npm run build`, `npm run typecheck`, `python -m unittest discover -s tests/python`, `node --test tests/node/*.test.cjs`, and `npm run audit:mockup` with a running fixture server on the correct base URL. Confirm `git status` shows only intended changes. Report the exact commands and results, and remind the owner that the new migration needs approval before it is applied to any database.
