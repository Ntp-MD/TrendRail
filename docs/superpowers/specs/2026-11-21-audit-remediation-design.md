# Audit Remediation — Design

Date: 2026-11-21

## Intent

The 2026-11-21 project audit found two critical tenant-scoping risks, a set of
boundary and correctness defects, several duplicated sources of truth, and a
long tail of cleanup. The owner wants all findings addressed. The stated goal is
to sweep away unnecessary things and polish the platform. This work remediates
the findings in risk-first phases, keeping the mockup audit green and prod data
untouched.

## Goals

- Make workspace scoping an enforced invariant instead of a per-call convention.
- Remove dead and duplicate code paths, and consolidate duplicated constants into
  single generated specs.
- Align identity/workspace/scope authorization so it fails closed in every variant.
- Fix the concrete correctness defects found in the worker, share counter, health
  endpoint, and hardcoded UI copy.
- Keep `npm run audit:mockup` passing and preserve mockup isolation (no Supabase).

## Non-goals

- No new user-facing features.
- No schema migrations unless a fix strictly requires one; RLS is already sound.
- No removal of `legacy/` — AGENTS.md requires keeping it.
- No edits to prod data or to generated build output.
- No rip-out of the two collection stacks; that split is documented as intentional.

## Anti-goals

- Introducing any global or override API that silently bypasses workspace scoping.
- Treating a null/missing workspace id as "no filter" (global read).
- Any change that makes mockup call Supabase or the backend.

## Constraints

- Work on `main` only; no git worktree and no moving the session directory.
- Shared stylesheets are mounted only in `apps/web/app/layout.tsx`.
- Prod is the only writable variant; mockup never calls Supabase; live is retired
  except `/api/health`.
- Fail closed on identity, workspace membership, and scope.
- One source of truth per fact; generate duplicated runtime/SQL constants from a spec.
- Verify each phase with the checks listed in AGENTS.md; do not write to prod.

## Approaches

Approach A — Risk-first, phased. Land small, independently verifiable phases in
descending risk. Each phase gets its own checks so regressions are easy to localize.
This is the chosen approach.

Approach B — Single coordinated sweep. One large diff touching every finding, then
one verification pass. Rejected: the diff is hard to review and a failure is hard
to bisect.

## The plan, phase by phase

### Phase 1 — Critical tenant scoping

- Drop the unsupported `WORKSPACES_ENABLED=0` legacy mode (`docs/deploy.md:87`,
  `docs/db.md:82`) and require a workspace context in prod. Add one authoritative
  helper for scoped reads that throws when context is missing and applies
  `workspace_id` unconditionally, removing the null-return branch in
  `apps/web/lib/workspaces/scoped.ts:10-15`.
- Replace the truthy checks at `apps/web/lib/data/items-query.ts:130-133`,
  `apps/web/lib/data/live.ts:108-130`, `apps/web/lib/data/counts.ts:22`,
  `apps/web/lib/data/freshness.ts:15`, and `apps/web/lib/data/jobs.ts:46`.
- Make an explicit null workspace id an error, never a dropped filter.
- Delete the unused unscoped `listProfiles` at `apps/web/lib/data/items.ts:45-52`
  (the used, correctly scoped implementation is in `lib/data/live.ts:294-310`).
- Add tests proving the filter is present and that missing context throws.

### Phase 2 — Boundary and correctness defects

- Keep the documented live rollback toggle (`docs/deploy.md:16,21`) but make it
  fail closed: when `APP_VARIANT=live`, require `LIVE_READ_ANON=1` (anon key + read
  views) or return 503. Remove the silent service-role fallback in
  `apps/web/lib/supabase/server.ts:15-19`; keep `/api/health` exempt.
- Remove the dead `/mock` branch in `apps/web/proxy.ts:124,127`.
- Align authorization so proxy and login callback authorize identically and fail
  closed: gate on membership unconditionally in
  `apps/web/lib/auth/app-access.ts:9-18` and drop or document the divergent
  `WORKSPACES_ENABLED` gate in `apps/web/proxy.ts:44-55`.
- Check response status in worker heartbeat, lease recovery, and patch writes
  (`apps/worker/src/index.ts:44-106`) and do not mark a job done on a failed write.
- Make the share view counter atomic via a single SQL update/RPC instead of the
  read-modify-write in `apps/web/lib/workspaces/shares.ts:116-133`.
- Keep `/api/health` unauthenticated — `docs/deploy.md:180` requires no auth in any
  variant and a scheduled monitor calls the public URLs (`scripts/check_health.py:16`).
  Privatize the payload instead: keep a public liveness response and strip the global
  item counts and worker/job metadata from the public body, keeping the short cache only
  on that reduced response (`apps/web/proxy.ts:29`, `apps/web/app/api/health/route.ts:14-18,50-57`).
  First confirm the external monitors (`scripts/check_health.py:16`,
  `tests/python/test_health_script.py:17-18`, `scripts/health_audit.py:145`) do not
  assert on the fields being removed.
- Keep the Python legacy API bound to loopback and assert that at startup
  (`backend/api/server.py:51-53`, `backend/runtime.py:90`); add a token to the
  state-changing endpoints.

### Phase 3 — Single source of truth

- Keep the consumer lists distinct rather than collapsing them to a union:
  `Source` has 7 values (incl. `gdelt`), `KNOWN_SOURCES` has 6, Python `SOURCES`
  has 8 (incl. `manual`), and `protocol.json:24` holds only the 3 agent-collectible
  sources. Delete the stale duplicates and add a parity test that asserts the
  lists stay aligned where they are meant to match, rather than introducing a
  code generator for six small lists (AGENTS.md: add no speculative abstraction).
- Generate AI `kind` values in runtime from one spec
  (`apps/web/lib/ai/store.ts:29,98`) and add a parity test asserting the SQL CHECK
  values stay in sync. Do not add a migration: the existing CHECK already holds the
  right values, `supabase/migrations/` is append-only, and a no-op migration would
  not change deployed databases.

### Phase 4 — i18n

- Move hardcoded Thai UI copy into the dictionary in `apps/web/lib/i18n.ts`:
  `apps/web/lib/data/scope.ts:30,65-66`, `apps/web/lib/data/live.ts:315-317`,
  `apps/web/lib/data/sources.ts:46,55-58`.
- Check both languages through the language switch after the change.

### Phase 5 — Low-risk cleanup

- Remove the unreachable mockup UI (`apps/web/app/page.tsx:27-44`,
  `apps/web/app/mock-home-data.ts`, `apps/web/app/mock-views/*`) and the duplicate
  invite route trees, after confirming the mockup fixture does not depend on them.
- Remove the committed environment IP (`apps/web/next.config.ts:10`) and fix the
  mojibake in `.env.example:1,4,10`.
- Replace masking `except Exception` blocks in legacy collectors
  (`backend/services/sources.py:97,101,240,385,470,550,607,711,727`) with
  structured outcomes where they hide real failures.
- Split oversized files only where the concerns are cleanly separable; treat the
  large generated fixture as a generated artifact rather than hand-refactoring it.
- Note device tokens in URL query strings (`backend/services/sources.py:196,238`)
  as a provider-side hardening item where header auth is supported.

## Verification and rollback per phase

- Phase 1: `npx tsc --noEmit -p apps/web/tsconfig.json`, Node fixture tests, then
  smoke the scoped routes. Rollback: revert the helper and restore the prior checks.
- Phase 2: web typecheck, worker typecheck, Node/Python tests, variant smoke.
  Rollback: each boundary change is an isolated commit that can be reverted.
- Phase 3: Python unittest + py_compile and Node tests; parity tests must pass.
  Rollback: revert the duplicated-list deletions if a parity test cannot be kept green.
- Phase 4: web typecheck and both languages through the language switch.
  Rollback: revert the dictionary entries.
- Phase 5: `npm run audit:mockup` plus Node/Python tests; dead-code removal must not
  break the mockup fixture. Rollback: restore the removed files.
- Full tree at the end: `npm run lint`, `npm run format:check`, `npm run build`.

## Decisions made during design review

- Legacy `WORKSPACES_ENABLED=0` mode is removed rather than supported, because the
  docs mark it unsupported; this makes scoping unconditional with no null branch.
- Live rollback is kept but fails closed (503) instead of silently using the
  service-role key; the documented rollback path is preserved.
- No code generator is added for source lists; stale duplicates are deleted and a
  parity test guards alignment, avoiding speculative abstraction.
- `/api/health` stays unauthenticated; the fix is to privatize the payload, not the
  endpoint, because the deploy docs and the scheduled monitor require a public 200.
- The AI-kind SQL CHECK is not regenerated via migration; runtime is generated from
  one spec and a parity test guards the SQL, respecting append-only history and the
  no-migration non-goal.
- The source-list spec keeps distinct named lists per consumer rather than a union,
  preserving the current filtering and device-agent boundaries.

## What is left to the builder

- The exact shape of the scoped-read helper and the legacy-mode behavior is a
  builder decision within the fail-closed constraint.
- Whether the Python legacy API gains a token or is only hardened by loopback
  binding is a builder decision, so long as state-changing endpoints are not
  remotely reachable.
- Which oversized files are worth splitting is a builder decision guided by
  clean separation of concerns.
- All verification commands and results are reported per phase as required by
  AGENTS.md.
