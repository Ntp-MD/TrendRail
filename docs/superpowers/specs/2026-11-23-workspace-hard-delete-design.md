# Workspace Hard Delete — Design

Date: 2026-11-23

## Intent

The owner treats a workspace like a folder: create it, rename it, and delete it
when it is no longer wanted. Today the app can create and rename workspaces, but
"delete" is only a soft archive with restore. Deleting a workspace permanently
requires an operator to clear child tables by hand, which is exactly what had to
be done during this session. The owner wants a self-service permanent delete with
a clear warning, and no restore path.

## Goals

- Give an owner a "Delete forever" action on every workspace they own, beside the
  existing archive action, guarded by a confirmation warning.
- Make the database itself remove every workspace-scoped row when the workspace
  row is removed, so no child table is left behind by a future code change.
- When the deleted workspace was the account's last active one, create a fresh
  empty "My workspace" automatically so the shell always has a workspace to render.
- Keep the owner-only, fail-closed guard: a member can never delete a workspace.

## Non-goals

- No trash, restore, or grace period for a permanent delete.
- No deletion of the auth user or of accounts that merely belong to the workspace.
- No cleanup of Storage thumbnails. Those objects are keyed by user id, not
  workspace id, so a correct cleanup needs a separate storage design; orphaned
  files are an accepted limitation of this change.
- No change to the existing archive/restore actions.

## Constraints

- Work on `main` only; no worktree and no session move.
- Prod is the only writable variant; mockup never calls Supabase.
- Fail closed on identity, workspace membership, and ownership.
- The workspace-scoped content FKs were added with `on delete restrict` in
  `20261115000000_workspaces.sql`: `items`, `profiles`, `keyword_stats`,
  `source_status`, `collector_records`, `collector_item_links`, `collector_state`,
  and `jobs`. Other workspace-scoped tables already use `on delete cascade`.
- The shell cannot render without an active workspace; `archiveOwnedWorkspace`
  already guards this case.

## Approaches

Approach A — Add an append-only migration changing those eight FKs from
`on delete restrict` to `on delete cascade`; the server action then issues a
single `DELETE` on `workspaces`. Chosen: referential integrity lives in the
database, so a new caller cannot forget to delete a child table. The cost is one
schema migration, which the owner approved when selecting this approach.

Approach B — Delete child tables one by one in the server action before deleting
the workspace. Rejected: every future workspace-scoped table must be added to a
hand-maintained list, and a miss surfaces as a production FK error.

Approach C — Wrap the cascade in a `SECURITY DEFINER` Postgres function called
through an RPC. Rejected for this change: atomic, but migration plus function plus
grants add more moving parts than the single-FK migration needs.

## Design

Migration (`supabase/migrations/20261123...workspace_delete_cascade.sql`): drop
and re-add the eight `workspace_id` foreign keys as `on delete cascade`. Keep the
same columns and nullability; this is a constraint-only change.

Server action (`workspace-admin-actions.ts`): add `deleteWorkspace(form)`. It
reads the workspace context, accepts only an id, resolves the owner from the
context, and deletes with `eq("id", id)` plus `eq("owner_id", accountId)` plus
`is("deleted_at", null)` so a stale tab or a member cannot delete another
workspace. If the deleted id was the current one, delete the workspace cookie.
If the account has no active membership left, insert a fresh owned workspace
named "My workspace" using the same slot and slug rules as
`createOwnedWorkspace`, then point the cookie at it. Flash a success toast,
revalidate `/live` with type `layout`, and redirect to `/live/settings` with a
`workspaceDeleted=1` flag.

UI (`workspace-admin.tsx`): next to the archive button for owners, render a
`ConfirmForm` labelled "Delete forever". Its warning states that all items,
members, invites, and share links in the workspace will be removed permanently
and cannot be restored. Reuse the existing confirmation component rather than
adding a new dialog pattern. Mirror the banner used for `workspaceArchived` so a
successful delete reports what happened.

Localization: add English and Thai strings for the button, warning, and success
message in `lib/i18n.ts`. Both languages must render through the language switch.

Verification:

- Node test with mocked server modules, following `workspace_rename.test.cjs`:
  owner guard, active guard, cookie clearing, last-workspace recreation, and a
  failed deletion that reports no success.
- `npx tsc --noEmit -p apps/web/tsconfig.json` with generated `.next*` type
  folders excluded; the checked-in tsconfig includes dev-server output that
  currently fails independently of this change.
- `node --test tests/node/*.test.cjs`.
- `npm run audit:mockup` where the environment has the Playwright browser; this
  machine currently lacks the chromium binary.
- Smoke `/live/settings` in the mockup to confirm the new button and warning
  render in both languages.

Open items settled by the owner: permanent delete, confirmation warning, and
automatic creation of a fresh empty workspace when the last one is deleted.
