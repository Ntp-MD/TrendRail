# Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remediate all findings from the 2026-11-21 audit in five risk-first phases, sweeping unnecessary code and polishing the platform without touching prod data.

**Architecture:** Web is a Next.js App Router app with three variants (prod writable, mockup fixture-only, live retired/rollback); data access flows through `lib/data/*` helpers using a service-role Supabase client in prod. The plan makes workspace scoping unconditional in prod, keeps live rollback but fails closed, removes duplicated constants and dead paths, moves hardcoded copy into i18n, and hardens the worker and legacy API. Python API/worker and append-only Supabase migrations are involved only where noted.

**Tech Stack:** Next.js/TypeScript, Supabase (PostgREST + RLS), Node test runner (`.test.cjs`), Python `unittest`, Biome/Ruff, npm scripts.

**Spec:** `docs/superpowers/specs/2026-11-21-audit-remediation-design.md`

## Global Constraints

- Work on `main` only; never create a worktree or move the session directory.
- No commits: AGENTS.md and harness rules require an explicit commit request. Do not run `git commit`.
- Shared stylesheets mounted only in `apps/web/app/layout.tsx`; never add `<link rel="stylesheet">` for them in a page/route layout.
- Prod is the only writable variant; mockup never calls Supabase or the backend; live is retired except `/api/health`.
- Fail closed on identity, workspace membership, and scope. In prod a missing workspace context must throw, never widen the query.
- `supabase/migrations/` is append-only; do not edit or delete existing migration files.
- Do not write tables in `.md` files; all `.md` in English.
- Verification per AGENTS.md; never write to prod.

## Review Focus

- **Missing workspace context in prod:** expect a thrown error / 503, never an unscoped read. Test: scoping task asserts `requireWorkspaceId()` throws without context and helpers call it.
- **Live with `LIVE_READ_ANON=0`:** expect 503, never a service-role fallback. Test: live boundary task asserts no service-role client is created in live.
- **Health monitor field removal:** expect external monitor scripts to keep passing. Test: health task runs `tests/python/test_health_script.py` payload assertions after stripping.
- **Mockup after dead-code removal:** expect `npm run audit:mockup` still green with no Supabase calls. Test: cleanup task runs the audit.
- **Both languages after i18n:** expect English and Thai through the switch. Test: i18n task checks both locales via fixture smoke.

---

### Task 1: Fail-closed workspace scoping

**Files:**
- Modify `apps/web/lib/workspaces/context.ts:31-34,104-109`
- Modify `apps/web/lib/workspaces/scoped.ts:10-15`
- Modify `apps/web/lib/data/items-query.ts:130-133`, `apps/web/lib/data/live.ts:108-130`, `apps/web/lib/data/counts.ts:22,46-51`, `apps/web/lib/data/freshness.ts:15,21`, `apps/web/lib/data/jobs.ts:46`
- Delete the duplicate `listProfiles` in `apps/web/lib/data/items.ts:45-52`
- Test: `tests/node/scoping.test.cjs` (new)

**Interfaces:**
- Consumes: `getWorkspaceContext()` from `context.ts`; `requireWorkspaceId(): Promise<string>` already defined at `context.ts:104`.
- Produces: `activeWorkspaceId(): Promise<string | null>` that returns `null` only outside prod and delegates to `requireWorkspaceId()` in prod. All scoped helpers keep their existing `if (workspaceId)` checks, but in prod the id can never be null.

- [ ] **Step 1: Write the failing test**

`tests/node/scoping.test.cjs` asserts: with `APP_VARIANT=prod` and no workspace context, `requireWorkspaceId()` rejects; with a context it resolves to the workspace id; `activeWorkspaceId()` returns null when `APP_VARIANT=mockup` and throws when prod + no context.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/node/scoping.test.cjs`
Expected: FAIL (prod-without-context does not throw).

- [ ] **Step 3: Make workspaces mandatory in prod**

In `context.ts`, change `workspacesEnabled()` to `return appVariant() === "prod"` (drop the env flag). Keep `requireWorkspaceId()` throwing when `!enabled` or no workspace.

- [ ] **Step 4: Rewrite `activeWorkspaceId()` in `scoped.ts`**

Signature stays `(): Promise<string | null>`. In prod return `await requireWorkspaceId()`; otherwise return `null`.

- [ ] **Step 5: Verify no prod caller can silently drop the filter**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json` then `node --test tests/node/*.test.cjs`
Expected: PASS; scoping test green.

- [ ] **Step 6: Smoke the scoped routes**

Start `npm run dev:mockup` and smoke `/live`, `/live/items`, `/live/settings`; mockup must serve fixtures with no Supabase. Prod smoke uses disposable local data only.

---

### Task 2: Live rollback fails closed; remove dead `/mock`

**Files:**
- Modify `apps/web/lib/supabase/server.ts:15-19`
- Modify `apps/web/proxy.ts:124-127,138-171`
- Test: `tests/node/web_auth.test.cjs` (extend), `tests/node/worker_health_route.test.cjs`

**Interfaces:**
- Consumes: `appVariant()` and `LIVE_READ_ANON`.
- Produces: `supabaseAdmin()` throws a clear 503-style error when `appVariant() === "live"` and `LIVE_READ_ANON !== "1"`.

- [ ] **Step 1: Write the failing test**

Extend `web_auth.test.cjs`: with `APP_VARIANT=live` and `LIVE_READ_ANON=0`, creating the admin client throws and no service-role key is used.

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/node/web_auth.test.cjs`
Expected: FAIL.

- [ ] **Step 3: Fail closed in `supabaseAdmin()`**

In `server.ts`, when `appVariant() === "live"`, require `LIVE_READ_ANON === "1"`; otherwise throw. Never select the service-role key in live.

- [ ] **Step 4: Remove the dead `/mock` branch**

Delete the `basePath === "/mock"` condition and redirect in `proxy.ts:124-132`. Keep the normal redirect home for mockup API/share/join.

- [ ] **Step 5: Verify**

Run: `node --test tests/node/*.test.cjs` and `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS; live still exempts `/api/health`.

---

### Task 3: Authorization, worker writes, and share counter

**Files:**
- Modify `apps/web/proxy.ts:44-55`
- Modify `apps/web/lib/auth/app-access.ts:9-18`
- Modify `apps/worker/src/index.ts:44-54,58-65,95-106`
- Modify `apps/web/lib/workspaces/shares.ts:116-133`
- Test: `tests/node/web_auth.test.cjs`, `tests/node/worker_health_route.test.cjs`, `npm run typecheck` (worker)

**Interfaces:**
- Consumes: `isWorkspaceMember()` from `lib/auth/workspace-access`.
- Produces: `canAccessAccount()` that uses workspace membership unconditionally in prod; worker write helper that throws on non-2xx.

- [ ] **Step 1: Write failing tests**

`web_auth.test.cjs`: a non-owner, non-member account is denied even with the env flag unset. Worker test: a failed `worker_status` write prevents the job from being marked done.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/node/*.test.cjs`
Expected: FAIL.

- [ ] **Step 3: Align authorization**

In `proxy.ts`, make `canAccessAccount()` call `isWorkspaceMember()` unconditionally for non-owners in prod; update `app-access.ts` to match and drop the "flag off" comment.

- [ ] **Step 4: Check worker DB writes**

In `apps/worker/src/index.ts`, after heartbeat, lease recovery, and patch writes, check response status; throw on failure and do not mark the job done. Mark done only after all writes succeed.

- [ ] **Step 5: Make the share counter atomic**

Replace the read-modify-write in `shares.ts:116-133` with a single SQL update/RPC that increments `view_count` atomically; propagate errors instead of swallowing them.

- [ ] **Step 6: Verify**

Run: `node --test tests/node/*.test.cjs`, `npm run typecheck`, `npm run audit:mockup`
Expected: PASS.

---

### Task 4: Privatize health payload

**Files:**
- Modify `apps/web/app/api/health/route.ts:14-18,50-57`
- Test: `tests/python/test_health_script.py`, `tests/node/worker_health_route.test.cjs`

**Interfaces:**
- Consumes: `countItems`, `getWorkerProgress`, `supabaseAdmin`.
- Produces: `GET /api/health` returning `{ ok, status, version, time }` publicly with `Cache-Control: public, s-maxage=30`; global item counts and worker/job metadata removed from the public body.

- [ ] **Step 1: Confirm monitor expectations**

Read `scripts/check_health.py`, `scripts/health_audit.py:145`, `tests/python/test_health_script.py`. If any asserts on `items`/`worker`/`workers`/`progress`, update it to the reduced schema in the same task.

- [ ] **Step 2: Write a failing test**

Assert the health response no longer contains `items`, `worker`, `workers`, or `progress`, still returns 200 with `ok: true`, and keeps the short public cache.

- [ ] **Step 3: Run to verify it fails**

Run: `node --test tests/node/worker_health_route.test.cjs`
Expected: FAIL.

- [ ] **Step 4: Reduce the payload**

In `route.ts`, keep the Supabase/worker checks for liveness but return only the reduced fields. Keep error 500 behavior and `x-request-id`.

- [ ] **Step 5: Verify both suites**

Run: `node --test tests/node/worker_health_route.test.cjs` and `python -m unittest tests/python/test_health_script.py`
Expected: PASS with monitor scripts updated to the reduced schema.

---

### Task 5: Harden the Python legacy API

**Files:**
- Modify `backend/api/server.py:51-61`
- Modify `backend/runtime.py:90`
- Test: `tests/python/test_core.py`

**Interfaces:**
- Consumes: existing request handler and `HOST` env binding.
- Produces: startup assertion that `HOST` is loopback unless an explicit opt-in token is configured; state-changing endpoints reject requests without the token when it is set.

- [ ] **Step 1: Write a failing test**

`tests/python/test_core.py` asserts startup refuses a non-loopback `HOST` when no token is configured, and that a state-changing endpoint returns 401 without the token when configured.

- [ ] **Step 2: Run to verify it fails**

Run: `python -m unittest discover -s tests/python`
Expected: FAIL.

- [ ] **Step 3: Enforce binding and token**

In `runtime.py`, validate `HOST` at startup. In `server.py`, add a token check for clear/import/export/item-write endpoints gated on an env token.

- [ ] **Step 4: Verify**

Run: `python -m unittest discover -s tests/python` and `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`
Expected: PASS.

---

### Task 6: Consolidate duplicated constants

**Files:**
- Modify `apps/web/lib/types.ts:2`, `apps/web/lib/data/items-query.ts:172`, `apps/web/lib/mock/fixtures.ts:3427`, `backend/db.py:30`, `backend/services/items.py:64-69,582`, `backend/api/server.py:263,411`
- Modify `apps/web/lib/ai/store.ts:29,98`
- Test: `tests/node/source_lists.test.cjs` (new), `tests/python/test_core.py`

**Interfaces:**
- Consumes: existing `Source` type and `KNOWN_SOURCES`.
- Produces: a `tests/node/source_lists.test.cjs` parity test pinning the intended per-consumer list values; AI kind parity test pinning runtime kinds to the SQL CHECK values.

- [ ] **Step 1: Write failing parity tests**

Assert: `KNOWN_SOURCES` equals its intended 6 values; the fixture source set matches; Python `SOURCES` keeps its 8 values; runtime AI kinds equal the SQL CHECK values parsed from the migration file.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/node/source_lists.test.cjs`
Expected: FAIL on the drifted entries (`gdelt`, `facebook`, `manual`).

- [ ] **Step 3: Remove stale duplicates**

Delete the unused/out-of-sync list entries so each consumer has one definition; do not collapse distinct lists into a union. Keep `protocol.json:24` agent sources unchanged.

- [ ] **Step 4: Pin AI kinds**

Generate runtime kinds from one constant in `store.ts`; add a parity test reading the SQL CHECK from the migration file. Do not add a migration.

- [ ] **Step 5: Verify**

Run: `node --test tests/node/*.test.cjs`, `python -m unittest discover -s tests/python`, `python -m py_compile backend/db.py`
Expected: PASS.

---

### Task 7: i18n hardcoded copy

**Files:**
- Modify `apps/web/lib/i18n.ts`
- Modify `apps/web/lib/data/scope.ts:30,65-66`, `apps/web/lib/data/live.ts:315-317`, `apps/web/lib/data/sources.ts:46,55-58`
- Test: fixture smoke in both locales

**Interfaces:**
- Consumes: existing dictionary in `lib/i18n.ts`.
- Produces: dictionary keys for the moved labels; no Thai literals in the three data helpers.

- [ ] **Step 1: Write a failing test**

Fixture test asserts no Thai character range appears in the three data helper files and that both locale dictionaries contain the new keys.

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/node/*.test.cjs`
Expected: FAIL.

- [ ] **Step 3: Move copy into the dictionary**

Add keys to `i18n.ts` for both locales; replace literals with lookups in the three helpers.

- [ ] **Step 4: Verify both languages**

Run `npm run dev:mockup` and smoke the affected views with the language switch in EN and TH.
Expected: labels change with the switch; no hardcoded Thai remains.

---

### Task 8: Dead code and config cleanup

**Files:**
- Delete unreachable `apps/web/app/page.tsx` mockup UI, `apps/web/app/mock-home-data.ts`, `apps/web/app/mock-views/*`, duplicate invite route trees — only after confirming no imports.
- Modify `apps/web/next.config.ts:10`
- Modify `.env.example:1,4,10` (mojibake)
- Modify `backend/services/sources.py:97,101,240,385,470,550,607,711,727` (fail-soft catches)
- Test: `npm run audit:mockup`, `node --test tests/node/*.test.cjs`, `python -m unittest discover -s tests/python`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: a smaller tree with the mockup fixture still green.

- [ ] **Step 1: Confirm no imports of the dead files**

Grep for imports of `mock-home-data`, `mock-views`, and the duplicate invite trees. If anything imports them, keep the file and narrow the task.

- [ ] **Step 2: Remove dead files and fix config**

Delete only confirmed-unreachable files; remove the committed IP from `next.config.ts`; fix `.env.example` encoding. Replace masking `except Exception` blocks with structured outcomes where they hide failures.

- [ ] **Step 3: Clear old evidence and run the mockup audit**

Delete PNGs in `screenshots/` first, then run `npm run audit:mockup`.
Expected: PASS, 11 routes, no Supabase/API calls.

- [ ] **Step 4: Verify**

Run `node --test tests/node/*.test.cjs` and `python -m unittest discover -s tests/python`
Expected: PASS.

---

### Task 9: Full-tree verification

- [ ] **Step 1: Run all checks**

Run: `npm run lint`, `npm run format:check`, `npm run build`, `npx tsc --noEmit -p apps/web/tsconfig.json`, `node --test tests/node/*.test.cjs`, `python -m unittest discover -s tests/python`
Expected: all PASS. On Windows CRLF, check touched files for format and let Linux CI decide the tree.

- [ ] **Step 2: Delete the completed spec and plan**

Per AGENTS.md, once delivery is verified remove `docs/superpowers/specs/2026-11-21-audit-remediation-design.md` and this plan file.

- [ ] **Step 3: Report**

Report what changed, the exact checks and results, any owner action, and anything unfinished. Do not commit unless explicitly asked.
