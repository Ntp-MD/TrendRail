# Workspace Rename Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner rename their active workspace from Settings, with a server-scoped write and TH/EN copy.

**Architecture:** Add one focused server action that updates `workspaces.name` scoped by `id` + `owner_id`, then surface it as a small form in the existing workspace Settings card. No schema change, no new table, no slug change; reads already use `workspaces.name`, so the switcher and headings update after `revalidatePath`.

**Tech Stack:** Next.js App Router server actions, Supabase service-role client (`supabaseAdmin`), existing `T` / `tr` i18n helpers, Node fixture tests with `typescript.transpileModule`.

**Spec:** `docs/superpowers/specs/2026-11-18-workspace-rename-design.md`

## Global Constraints

- Prod variant, workspaces flag on; use `workspaceContext()` (calls `assertWritable()`) like other workspace admin actions.
- Owner-only: the write must carry `.eq("owner_id", context.accountId)` so a member's direct POST cannot change the name.
- Validation copied verbatim from create: trimmed, non-empty, `slice(0, 80)`.
- `slug` is never changed.
- English-only Markdown, prose and lists, no tables.
- No new dependencies. Follow existing CSS classes (`workspace-form`, `btn`) and the `?workspaceError=name` redirect pattern.

## Review Focus

- Non-owner direct POST → must not rename; Task 1 test asserts `.eq("owner_id", ...)` is on the update chain.
- Empty or whitespace-only name → redirect `?workspaceError=name`, zero DB calls; Task 1 test.
- Name longer than 80 chars → stored value is exactly 80 chars; Task 1 test.
- Archived workspace → no rename; Task 1 test asserts `.is("deleted_at", null)` on the chain (builder call: adds this guard beyond the spec for safety).
- After rename, the switcher pill and Settings heading show the new name; Task 3 real browser check.

---

### Task 1: `renameWorkspace` server action + regression test

**Files:**
- Modify: `apps/web/app/live/(shell)/workspace-admin-actions.ts` (add export after `createOwnedWorkspace`, around line 293)
- Create: `tests/node/workspace_rename.test.cjs`

**Interfaces:**
- Consumes: `workspaceContext()` (line 31), `text()` helper (line 59), `supabaseAdmin()`, `flashToast`, `revalidatePath`, `redirect`.
- Produces: `renameWorkspace(form: FormData): Promise<void>` used by Task 2's form `action`.

- [ ] **Step 1: Write the failing test**

Create `tests/node/workspace_rename.test.cjs` using the loader + mock pattern from `tests/node/queue_actions.test.cjs`. Mock `next/cache`, `next/navigation` (`redirect` throws `REDIRECT:<url>`), `@/lib/supabase/server`, `@/lib/toast`, `@/lib/variant`, `@/lib/workspaces/context` (returns `{ enabled: true, accountId: "owner-1", workspace: { workspaceId: "ws-1", isOwner: true } }`), and stub every remaining import of `workspace-admin-actions.ts` with a no-op object. Build a chainable DB client capturing `from/update/eq/is` calls. Add four tests:

```js
test("renames with owner and active-workspace guards", async () => {
  await assert.rejects(() => actions.renameWorkspace(form({ id: "ws-1", name: "  New Name  " })), /REDIRECT:\/live\/settings/);
  assert.deepEqual(calls.find(([op]) => op === "update")[1], { name: "New Name" });
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "id" && val === "ws-1"));
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "owner_id" && val === "owner-1"));
  assert.ok(calls.some(([op, col]) => op === "is" && col === "deleted_at"));
});
test("empty name redirects without a DB write", ...) // expect REDIRECT:/live/settings?workspaceError=name, zero update calls
test("long name is truncated to 80 chars", ...) // 100-char input -> stored name length 80
test("member submit still scopes to owner_id", ...) // context.accountId = "member-2" -> eq("owner_id","member-2")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/node/workspace_rename.test.cjs`
Expected: FAIL — `renameWorkspace is not a function` / export missing.

- [ ] **Step 3: Implement `renameWorkspace`**

In `apps/web/app/live/(shell)/workspace-admin-actions.ts` add:

```ts
export async function renameWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  if (!context.accountId) redirect("/live/settings?workspaceError=auth");
  const id = text(form, "id");
  const name = text(form, "name").slice(0, 80);
  if (!id || !name) redirect("/live/settings?workspaceError=name");
  const { error } = await supabaseAdmin()
    .from("workspaces")
    .update({ name })
    .eq("id", id)
    .eq("owner_id", context.accountId)
    .is("deleted_at", null);
  if (error) redirect("/live/settings?workspaceError=workspace");
  await flashToast("Workspace renamed");
  revalidatePath("/live", "layout");
  redirect("/live/settings?workspaceRenamed=1");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/node/workspace_rename.test.cjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/live/'(shell)'/workspace-admin-actions.ts tests/node/workspace_rename.test.cjs
git commit -m "feat: add owner-scoped workspace rename action"
```

---

### Task 2: Settings rename form + i18n

**Files:**
- Modify: `apps/web/components/live/workspace-admin.tsx` (import `renameWorkspace` near line 5; add form after the create form block ending line 258)
- Modify: `apps/web/lib/i18n.ts` (workspace admin section, around line 435)

**Interfaces:**
- Consumes: `renameWorkspace` from Task 1, `SubmitButton`, `T`, `tr`, current `workspace` object (`id`, `name`, `isOwner`).
- Produces: no new exported interface; UI wired to the action.

- [ ] **Step 1: Add i18n keys**

In `apps/web/lib/i18n.ts`, add three TH→EN mappings: `"เปลี่ยนชื่อ workspace": "Rename workspace"`, `"ชื่อ workspace ใหม่": "New workspace name"`, `"บันทึกชื่อใหม่": "Save name"`. The success toast uses the English literal `"Workspace renamed"` (Task 1), matching `"Workspace created"` and `"Workspace archived"`, so it needs no key. The `?workspaceError=name` redirect already maps to an existing message in `WORKSPACE_ERRORS`. Verify both languages render through `T`/`tr`.

- [ ] **Step 2: Add the rename form**

In `workspace-admin.tsx`, import `renameWorkspace` and render, only when `workspace.isOwner`, a `<form action={renameWorkspace} className="workspace-form">` with hidden `id={workspace.workspaceId}`, a labelled `<input name="name" required maxLength={80} defaultValue={workspace.name} placeholder={tr(lang, "ชื่อ workspace ใหม่")}>`, and `<SubmitButton pendingTh="กำลังบันทึก…"><T th="บันทึกชื่อใหม่" /></SubmitButton>`. Place it directly after the create-workspace block so it inherits the same card styling.

- [ ] **Step 3: Verify types, lint, and i18n coverage**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json && node --test tests/node/i18n.test.cjs`
Expected: tsc exit 0, i18n tests PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/components/live/workspace-admin.tsx apps/web/lib/i18n.ts
git commit -m "feat: add workspace rename form to Settings"
```

---

### Task 3: Real browser smoke (fixture-safe, restore original name)

**Files:**
- None committed; temporary script under `C:\Users\ITOP\AppData\Local\Temp\opencode\`.

**Interfaces:**
- Consumes: Task 1 action and Task 2 form on the running dev server at `127.0.0.1:3000`.
- Produces: screenshot paths and a pass/fail statement in the final report.

- [ ] **Step 1: Write and run a headless script**

Log in with `E2E_PROD_EMAIL` / `E2E_PROD_PASSWORD` from `.env.local` (never print values), go to `/live/settings`, read the current workspace name from the rename input's `defaultValue`, fill a temp name ending in `-e2e`, submit, wait for the success toast, and assert the rename input and the topbar workspace pill both show the temp name. Then rename back to the original and assert both show the original. Capture `rename-before.png`, `rename-temp.png`, `rename-restored.png`. Use `headless=True`, a fresh temporary profile, and never attach to the owner's browser.

- [ ] **Step 2: Report**

State the exact before/temp/original names observed and whether both UI surfaces updated. If any step fails, leave the workspace at its original name and report the failure.

- [ ] **Step 3: Final verification**

Run: `npm run lint && npm run format:check && npm run build && node --test tests/node/*.test.cjs && python -m unittest discover -s tests/python`
Expected: all exit 0.
