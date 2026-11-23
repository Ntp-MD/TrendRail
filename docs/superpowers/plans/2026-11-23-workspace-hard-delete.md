# Workspace Hard Delete Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a workspace owner permanently delete a workspace with a confirmation warning, with all workspace-scoped data removed by database cascade and a fresh empty workspace created when the last one is deleted.

**Architecture:** An append-only migration changes the eight `workspace_id` foreign keys from `on delete restrict` to `on delete cascade`, so one `DELETE` on `workspaces` removes all child rows. A server action guards ownership and active state, clears the workspace cookie when needed, and recreates an empty "My workspace" when the account has no membership left. The Settings UI reuses `ConfirmForm` for the warning.

**Tech Stack:** PostgreSQL/Supabase (PostgREST), Next.js App Router server actions, React 19, TypeScript, node:test with TypeScript transpilation for action tests.

**Spec:** `docs/superpowers/specs/2026-11-23-workspace-hard-delete-design.md`

## Global Constraints

- Work on `main` only; never create a worktree or move the session directory.
- Fail closed on identity, workspace membership, ownership, and scope.
- Prod is the only writable variant; mockup never calls Supabase.
- Migrations are append-only under `supabase/migrations/`.
- All `.md` files are English only and contain no tables.
- Shared stylesheets are mounted only in `apps/web/app/layout.tsx`.
- Run the checks named in each task; report failures and skips rather than claiming success.
- On code changes, run the relevant Biome/Ruff checks on touched files.

## Review Focus

- A member submitting a stale tab's delete form must not delete the owner's workspace → Task 2 owner/active guard test.
- Deleting the account's last active workspace must leave a usable app → Task 2 last-workspace recreation test.
- Deleting the current workspace must not leave a cookie pointing at a missing id → Task 2 cookie test.
- A failed `DELETE` must not report success or create a replacement workspace → Task 2 error-path test.
- The warning must state permanent loss in both languages → Task 3 i18n and UI source contract test.

---

### Task 1: Cascade migration

**Files:**
- Create: `supabase/migrations/20261123000000_workspace_delete_cascade.sql`
- Test: `tests/node/workspace_delete_cascade.test.cjs`

**Interfaces:**
- Consumes: the eight `workspace_id` FK definitions in `supabase/migrations/20261115000000_workspaces.sql` lines 355-362.
- Produces: database-level cascade for `items`, `profiles`, `keyword_stats`, `source_status`, `collector_records`, `collector_item_links`, `collector_state`, `jobs`.

- [ ] **Step 1: Write the failing contract test**

Create `tests/node/workspace_delete_cascade.test.cjs` using `node:test` and `node:assert/strict`. Read the new migration file and assert that it contains a `drop constraint` and an `add column`/`add constraint` with `on delete cascade` for each of the eight table names listed in Interfaces, and that none of those eight lines contains `on delete restrict`. Assert the file path matches the append-only naming convention `^2026\d{10}_`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/workspace_delete_cascade.test.cjs`
Expected: FAIL because the migration file does not exist.

- [ ] **Step 3: Write the migration**

In the new migration, drop each existing `workspace_id` FK constraint using the actual constraint names from `20261115000000_workspaces.sql`, then re-add each as `uuid references public.workspaces (id) on delete cascade`. Keep column nullability unchanged. Do not drop or recreate any columns.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/workspace_delete_cascade.test.cjs`
Expected: PASS.

- [ ] **Step 5: Apply the migration to the configured Supabase project**

Run: `supabase db push --linked`
Expected: the new migration is reported as applied. If the CLI is not linked to the project, stop and report that the owner must apply the migration before the feature can work; do not continue to Task 2 as if it were applied.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261123000000_workspace_delete_cascade.sql tests/node/workspace_delete_cascade.test.cjs
git commit -m "feat(db): cascade workspace-scoped rows on workspace delete"
```

### Task 2: Owner-guarded delete action

**Files:**
- Modify: `apps/web/app/live/(shell)/workspace-admin-actions.ts` (add `deleteWorkspace` after `archiveOwnedWorkspace`)
- Test: `tests/node/workspace_delete.test.cjs`

**Interfaces:**
- Consumes: `workspaceContext()`, `text()`, `supabaseAdmin()`, `flashToast`, `revalidatePath`, `redirect`, `WORKSPACE_COOKIE` from the existing action module; `WorkspaceContext.memberships` from `lib/workspaces/context.ts`.
- Produces: `export async function deleteWorkspace(form: FormData): Promise<void>` that redirects on every path.

- [ ] **Step 1: Write the failing action tests**

Create `tests/node/workspace_delete.test.cjs` by copying the module-loading harness from `tests/node/workspace_rename.test.cjs` (transpile the action module with `typescript`, mock `@/lib/supabase/server`, `@/lib/workspaces/context`, `next/headers`, `next/navigation`, `next/cache`, `@/lib/toast`, `@/lib/variant`, and `@/lib/auth/platform`). Add tests asserting:

- an owner deleting `ws-1` issues `delete` on `workspaces` with `eq("id","ws-1")`, `eq("owner_id","owner-1")`, and `is("deleted_at", null)`, then flashes "Workspace deleted", revalidates `/live` with `layout`, and redirects to `/live/settings?workspaceDeleted=1`;
- a member (`isOwner: false`, account `member-2`) submitting `ws-1` produces no `delete` call and redirects with an error;
- an empty `id` produces no `delete` call;
- when `memberships` has exactly one entry matching the deleted id, the action inserts a workspace with `name: "My workspace"` and an `owner_id` of the account, sets `WORKSPACE_COOKIE` to the new id, and redirects to `/live`;
- when another membership remains, no insert occurs and the cookie is cleared only if the deleted id was the current workspace;
- a `delete` error or zero matched rows redirects with `workspaceError=workspace`, flashes no success toast, and performs no insert.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/workspace_delete.test.cjs`
Expected: FAIL because `deleteWorkspace` is not exported.

- [ ] **Step 3: Implement `deleteWorkspace`**

Implement the action in `apps/web/app/live/(shell)/workspace-admin-actions.ts`. Use `context.memberships.length === 1 && context.memberships[0].workspaceId === id` as the last-workspace condition. For the replacement workspace, reuse the `name`, `slug: workspace-${randomUUID()}`, `owner_id`, cookie options, and error handling used by `createOwnedWorkspace` at lines 267-291. Mirror `renameWorkspace`'s zero-matched-row check: treat an empty `data` array as an error.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/workspace_delete.test.cjs`
Expected: PASS.

- [ ] **Step 5: Verify types**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json` with generated `.next*` type folders excluded (use a temporary tsconfig that extends `apps/web/tsconfig.json` with `include: ["next-env.d.ts", "**/*.ts", "**/*.tsx"]` and `exclude: ["node_modules", ".next", ".next-mockup", ".next-local-prod"]`).
Expected: no output. Remove the temporary tsconfig after the run.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/live/(shell)/workspace-admin-actions.ts" tests/node/workspace_delete.test.cjs
git commit -m "feat(web): add owner-guarded permanent workspace delete action"
```

### Task 3: Confirmation UI and localized warning

**Files:**
- Modify: `apps/web/components/live/workspace-admin.tsx` (props, success banner, owner row buttons)
- Modify: `apps/web/app/live/(shell)/settings/page.tsx` (searchParams type and `WorkspaceAdmin` props)
- Modify: `apps/web/lib/i18n.ts` (workspace admin strings)
- Test: `tests/node/workspace_delete_ui.test.cjs`

**Interfaces:**
- Consumes: `deleteWorkspace` from Task 2; `ConfirmForm` from `components/live/confirm-form.tsx`; `T`/`tr` from the i18n provider.
- Produces: `workspaceDeleted?: string` prop on `WorkspaceAdmin`, threaded from `settings/page.tsx` search params.

- [ ] **Step 1: Write the failing UI contract test**

Create `tests/node/workspace_delete_ui.test.cjs` asserting: `workspace-admin.tsx` imports `deleteWorkspace` and `ConfirmForm`, renders `<ConfirmForm` with `action={deleteWorkspace}`, and contains a `T th=` string for a delete warning; `settings/page.tsx` declares `workspaceDeleted?: string` and passes `workspaceDeleted={sp.workspaceDeleted}`; `lib/i18n.ts` maps the warning string to an English sentence containing "permanently" and the success string to "Workspace deleted".

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/workspace_delete_ui.test.cjs`
Expected: FAIL on the first missing assertion.

- [ ] **Step 3: Add the i18n strings**

Add Thai source keys and English values to the workspace-admin block in `apps/web/lib/i18n.ts`: the confirm dialog title, the warning message (stating all items, members, invites, and share links are removed permanently and cannot be restored), the confirm label, and the success banner " Workspace deleted".

- [ ] **Step 4: Wire the success banner**

Add `workspaceDeleted?: string` to the props of `WorkspaceAdmin` and its call site in `settings/page.tsx`, and render a `chart-note` banner next to the existing `workspaceArchived` banner showing the new success string.

- [ ] **Step 5: Add the delete button**

Inside the owner branch of the memberships table (next to the `archiveOwnedWorkspace` form at `workspace-admin.tsx:197-203`), render a `ConfirmForm` with `action={deleteWorkspace}`, the hidden workspace `id`, a danger-styled submit button labelled "Delete forever", and the warning strings from Step 3. Do not render it for non-owners.

- [ ] **Step 6: Run the test to verify it passes**

Run: `node --test tests/node/workspace_delete_ui.test.cjs`
Expected: PASS.

- [ ] **Step 7: Run the broader checks**

Run: `node --test tests/node/*.test.cjs`
Expected: 0 failures.
Run: `npm run audit:mockup` if the Playwright chromium binary is installed; otherwise report it as skipped with the reason.
Smoke `/live/settings` in the mockup with the language switch set to both TH and EN and confirm the delete button and warning render. If the button does not appear because the preview fixture supplies no owned workspace, update `apps/web/lib/mock/fixtures.ts` so the mockup shows the new control, then rerun `npm run audit:mockup`.

- [ ] **Step 8: Commit**

```bash
git add apps/web/components/live/workspace-admin.tsx "apps/web/app/live/(shell)/settings/page.tsx" apps/web/lib/i18n.ts tests/node/workspace_delete_ui.test.cjs
git commit -m "feat(web): add confirmed permanent workspace delete button"
```
