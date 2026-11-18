# Source Capability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Search Now source picker show only no-setup sources plus sources connected from the Sources page.

**Architecture:** A single registry describes each source's run mode and setup requirement. A new append-only Supabase table records workspace-level connection status reported by the local worker. Both the picker and the Sources page read those two inputs. No scheduler, API, or new collector is added.

**Tech Stack:** Next 16 App Router, TypeScript, Supabase service-role server client, Python stdlib collector worker, Node fixture tests, headless Playwright audit.

**Spec:** `docs/superpowers/specs/2026-11-18-source-capability-design.md`

## Global Constraints

- The owner approved this approach and the schema change. Migrations are append-only; never edit an applied one.
- RLS must scope rows to the workspace, and the service role stays server/worker-only.
- Collection stays manual-only. Do not add a scheduler, framework, dependency, environment setting, source, or collector.
- Do not store BYOK secret values, API keys, or session contents in the connection table.
- Prod is the only writable deployment; mockup stays Supabase-free.
- UI copy uses Thai source strings with English mappings in `lib/i18n.ts`.
- Markdown stays English with no tables.
- The working tree has 3 unpushed commits from earlier work. Stage only the files named in each task; do not push.

## Review Focus

- A source needing no setup must appear in the picker even if no worker has ever run. Test: Task 2 registry membership.
- A Playwright source with a session must appear only after the worker reports `connected`. Test: Task 3 worker upsert and Task 4 picker derivation.
- A Playwright source without a session must stay visible on the Sources page with setup guidance but out of the picker. Test: Task 4 two-language Sources render.
- Connection rows from another workspace must never affect the current picker. Test: Task 2 query scope assertion.
- No secret value may be written to the connection table. Test: Task 3 payload assertion.

---

### Task 1: Connection table migration

**Files:**
- Create: `supabase/migrations/20261118000000_source_connections.sql`
- Test: `tests/python/test_source_connections_migration.py` (new)

**Interfaces:**
- Produces: table `public.source_connections` with columns `id`, `workspace_id`, `source_id`, `status`, `setup_kind`, `connected_at`, `updated_at`; unique `(workspace_id, source_id)`; RLS enabled with member read and no authenticated write policy.

- [ ] **Step 1: Write the failing test**

Create `tests/python/test_source_connections_migration.py` using stdlib unittest. Read the migration file and assert it contains `create table public.source_connections`, `references public.workspaces`, `unique (workspace_id, source_id)`, `alter table public.source_connections enable row level security`, and the status check values `connected`, `needs_setup`, `disconnected`.

- [ ] **Step 2: Run it and confirm it fails**

Run: `python -m unittest tests.python.test_source_connections_migration -v`
Expected: FAIL because the file does not exist.

- [ ] **Step 3: Create the migration**

Write the append-only migration with the columns and constraints in the Interfaces block. Add a `touch_updated_at` trigger consistent with existing migrations, and a select policy for members using the existing `is_workspace_member(workspace_id)` helper. Do not add an authenticated insert/update/delete policy.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `python -m unittest tests.python.test_source_connections_migration -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261118000000_source_connections.sql tests/python/test_source_connections_migration.py
git commit -m "feat: add source connection state table"
```

---

### Task 2: Registry and connection reader

**Files:**
- Modify: `apps/web/lib/data/sources.ts`
- Create: `apps/web/lib/data/source-connections.ts`
- Create: `tests/node/source_capability.test.cjs`

**Interfaces:**
- Consumes: `SOURCE_ROADMAP` and `SOURCE_LABELS` from `apps/web/lib/data/sources.ts`.
- Produces: `runMode` and `setup` fields on the source model; `FETCH_SOURCES` remains exported with its existing shape; `getSourceConnections(workspaceId: string | null): Promise<Record<string, "connected" | "needs_setup" | "disconnected">>`; `pickerSources(statuses): FetchSource[]`.

- [ ] **Step 1: Write the failing test**

Create `tests/node/source_capability.test.cjs` with the repo's `loadTs` harness. Assert:
- YouTube and Google News have `setup: "none"` and are in `pickerSources({})`.
- TikTok, FB Ads, and TikTok Ads have `setup: "session"`.
- GDELT has `runMode: "collector"` and is not in `pickerSources({})`.
- A `session` source with status `connected` is in `pickerSources({tiktok:"connected"})`.
- `getSourceConnections` applies `.eq("workspace_id", <id>)` and selects only `source_id,status`.

- [ ] **Step 2: Run it and confirm it fails**

Run: `node --test tests/node/source_capability.test.cjs`
Expected: FAIL because fields and reader do not exist.

- [ ] **Step 3: Implement registry fields and reader**

Add `runMode` and `setup` to the source types and every roadmap entry. Derive `FETCH_SOURCES` from the same entries, keeping the existing `label`, `detail`, and `defaultChecked` values. In `source-connections.ts`, read `source_connections` through `supabaseAdmin()` with workspace scope and return a source-id to status map. Short-circuit to an empty map when `appVariant() === "mockup"` so the demo never calls Supabase. Implement `pickerSources` as a pure function: `setup === "none" && runMode !== "collector"` or status `connected`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test tests/node/source_capability.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/data/sources.ts apps/web/lib/data/source-connections.ts tests/node/source_capability.test.cjs
git commit -m "feat: derive source picker capability from registry"
```

---

### Task 3: Worker reports connection status

**Files:**
- Modify: `backend/collectors/worker.py`
- Create: `tests/python/test_worker_source_connections.py`

**Interfaces:**
- Consumes: `db._request`, `db.workspace_id`, local `sessions/<platform>/` directories.
- Produces: `report_source_connections()` called from `heartbeat()`, upserting rows into `source_connections` with no secret values.

- [ ] **Step 1: Write the failing test**

Create `tests/python/test_worker_source_connections.py`. Patch `worker.db._request`, `worker.db.workspace_id`, and `Path.exists`. Assert:
- `tiktok` maps to `sessions/tiktok`, `fbads` to `sessions/facebook`.
- A present session produces `status: "connected"`; an absent one produces `"needs_setup"`.
- The payload contains only `workspace_id`, `source_id`, `status`, `setup_kind`, `connected_at` (or null), `updated_at` — never a key or cookie.

- [ ] **Step 2: Run it and confirm it fails**

Run: `python -m unittest tests.python.test_worker_source_connections -v`
Expected: FAIL because the function does not exist.

- [ ] **Step 3: Implement in `backend/collectors/worker.py`**

Add a platform mapping and `report_source_connections()` that checks session directories under the repo root and upserts via `db._request("POST", "source_connections", payload, prefer="resolution=merge-duplicates")`. Call it from `heartbeat()` after the existing `worker_status` write. Swallow and log failures so a connection report never stops the worker. Keep `setup_kind` as `"session"` for these sources.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `python -m unittest tests.python.test_worker_source_connections -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/collectors/worker.py tests/python/test_worker_source_connections.py
git commit -m "feat: report local source sessions to Supabase"
```

---

### Task 4: Sources page, picker, fixtures, and checks

**Files:**
- Modify: `apps/web/app/live/(shell)/sources/page.tsx`
- Modify: `apps/web/components/live/fetch-strip.tsx`
- Modify: `apps/web/app/live/(shell)/page.tsx`
- Modify: `apps/web/lib/mock/previews.ts`
- Modify: `tests/node/mockup_contract.test.cjs`
- Modify: `apps/web/lib/i18n.ts` only if new Thai strings are introduced

**Interfaces:**
- Consumes: `getSourceConnections`, `pickerSources`, `FETCH_SOURCES`, `SOURCE_ROADMAP`, worker-reported statuses.
- Produces: a picker with the derived source list; a Sources page showing setup requirements and connection status; mockup fixtures for both states.

- [ ] **Step 1: Write the failing contract test**

In `tests/node/mockup_contract.test.cjs`, assert that `previews.ts` exports `MOCK_SOURCE_CONNECTIONS` and that the mockup branch of the overview passes a derived picker list containing only YouTube and Google News unless a connection fixture marks a source connected.

- [ ] **Step 2: Run it and confirm it fails**

Run: `node --test tests/node/mockup_contract.test.cjs`
Expected: FAIL because the fixture does not exist.

- [ ] **Step 3: Wire the data into the pages**

The overview page loads `getSourceConnections(activeWorkspaceId())` and passes `pickerSources(statuses)` into `FetchStrip`. `FetchStrip` renders the passed list instead of importing `FETCH_SOURCES` directly, and its note comes from the registry. The Sources page renders connection status and setup guidance from the same fields; keep health rendering for wired sources.

- [ ] **Step 4: Add mockup fixtures and i18n**

Add `MOCK_SOURCE_CONNECTIONS` in the hand-maintained section of `previews.ts` with one connected session source. Add English mappings for any new Thai strings. Do not edit the generated section of `fixtures.ts`.

- [ ] **Step 5: Run full checks**

Run:
```bash
npx tsc --noEmit -p apps/web/tsconfig.json
node --test tests/node/*.test.cjs
python -m unittest discover -s tests/python
npm run audit:mockup
```
Expected: all pass; mockup audit covers 10 routes.

- [ ] **Step 6: Verify both languages in a headless browser**

Run a temporary Playwright script against `/mock/live` with `trendrail-lang=en` and `th`. Assert the picker shows only no-setup sources plus the connected fixture, and that all labels are translated.

- [ ] **Step 7: Commit**

```bash
git add "apps/web/app/live/(shell)/sources/page.tsx" apps/web/components/live/fetch-strip.tsx "apps/web/app/live/(shell)/page.tsx" apps/web/lib/mock/previews.ts tests/node/mockup_contract.test.cjs apps/web/lib/i18n.ts
git commit -m "feat: show connected sources in the picker"
```
