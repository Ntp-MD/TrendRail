# Workspace rename — short design

## Intent

The signed-in owner cannot change a workspace name after creation. The name is set once in
`createOwnedWorkspace` (or defaulted to "My workspace" in `ensurePersonalWorkspace`) and is
only ever read afterwards. Add an owner-only rename path so the name shown in the workspace
switcher and Settings can be corrected without archiving and recreating the workspace.

## Goals

- Owner can rename their own active workspace from Settings → Workspace.
- Write is server-side, service-role, and scoped to `id` + `owner_id` (fail closed).
- Same validation as create: trimmed, non-empty, at most 80 characters.
- TH/EN copy and a fixture test.

## Non-goals

- No change to `slug`. It is generated as `workspace-<uuid>` at creation and is not used in
  URLs or display, so leaving it stable avoids touching share links or fixtures.
- No rename for members or admins; only the owner.
- No rename of roles, profiles, keywords, or any other named entity.

## Constraints

- Prod variant only, workspaces flag on, like every other workspace admin action.
- Use the existing `supabaseAdmin()` client and `workspaceContext()` helper.
- Reuse the `workspace-form` / `btn` classes and the existing error-redirect pattern
  (`?workspaceError=...`) rather than adding new UI machinery.
- English-only Markdown, prose and lists, no tables (repo docs rule).

## Approaches

- **Add a dedicated `renameWorkspace` server action (chosen).** Small, explicit, and mirrors
  `archiveOwnedWorkspace`/`restoreOwnedWorkspace`. A generic "update workspace" action would
  need a field allowlist to avoid exposing `owner_id` or `deleted_at`, so it is more code and
  more risk for no benefit.
- **Reuse `createOwnedWorkspace` with an id.** Rejected: that action enforces slot limits,
  switches the active cookie, and inserts a row; renaming would fight all three.

## The how (approved)

- New export `renameWorkspace(form: FormData)` in
  `apps/web/app/live/(shell)/workspace-admin-actions.ts`: resolve `workspaceContext()`, require
  `accountId` and a form `id`, trim and validate `name` (non-empty, `slice(0, 80)`), then
  `supabaseAdmin().from("workspaces").update({ name }).eq("id", id).eq("owner_id", accountId)`.
  Redirect to `?workspaceError=name` on empty input; flash a success toast, `revalidatePath`
  the layout, and redirect back to Settings on success.
- Settings UI in `apps/web/components/live/workspace-admin.tsx`: a small rename form next to
  each owned, active membership, reusing `workspace-form` and the existing name input. It
  submits hidden `id` plus the editable `name`. Only owners see it.
- i18n keys in `apps/web/lib/i18n.ts` for the label, placeholder, button, and toast, with TH
  source text and EN mapping.
- Fixture test in `tests/node/` loading the action module with a mocked `supabaseAdmin`,
  asserting the `update`/`eq` chain, owner scoping, and empty-name redirect.

## Left to the builder

- Exact label wording and where the form sits inside the membership row.
- Toast text wording consistent with "Workspace created" / "Workspace archived".
