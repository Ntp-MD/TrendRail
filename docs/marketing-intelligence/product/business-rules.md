# Business Rules

**Source of truth:** repository code and migrations. Where code and docs differ, the deployed database wins for schema and the server actions win for behavior. All rules below were verified in the working tree on 2026-11-27.

## Accounts and access

- The app is invite-only. Owner always passes; other accounts need an active workspace membership. Missing identity, membership, or workspace context fails closed with 401/403/503.
- `WORKSPACES_ENABLED=0` is unsupported and untested; do not present it as a mode.
- `/api/health` and `/api/share*` are exempt from auth; `/live/join/*` is exempt for invite acceptance.
- Google OAuth exists but was observed disabled on the login screen. Do not promise it.
- Stale Supabase sessions are cleared, including chunked auth cookies.

## Workspaces and limits

- Maximum 3 owned workspaces and 2 shared memberships per account; the SQL triggers and web helpers must agree.
- Archiving a workspace frees the owner slot. Deleting is owner-only and cascades.
- One owner per workspace; ownership is immutable except through a guarded transfer.
- Workspace names are 1-80 characters; roles are 1-32 characters and cannot reuse system names.
- A workspace is mandatory for all data; there is no supported owner-only legacy mode.

## Roles and permissions

- Delegable permissions: `items.view`, `items.manage`, `collect.run`, `sources.manage`, `exports.run`, `members.manage`, `sharing.manage`.
- Owner-only permissions: `roles.manage`, `workspace.settings`, `workspace.delete`, `workspace.transfer`.
- System roles: admin (all delegable), editor (view/manage items, collect, manage sources, export), viewer (view items).
- The owner bypasses the catalog. Members need the exact permission. UI flags are discovery only; server actions are authoritative.

## Sources and collection

- Search Now sources: youtube, gnews, web, google_trends, wikipedia (inline); tiktok, fbads, ttads (playwright).
- Inline sources run on Vercel through Next `after()`; Playwright sources are re-queued for the local worker. No scheduler creates jobs.
- A collect job payload requires `mode='manual'`, keyword ≤120 characters, `max_records` 1-100, matching quality-rules version, and `dry_run` when writes are disabled.
- Jobs run queued → running → done/error/cancelled with a lease; both workers filter to `execution_target='server'`; retries stop after `WORKER_MAX_ATTEMPTS=3`.
- Cancellation is a request flag checked by the worker; a cancelled device attempt becomes terminal only after the agent acknowledges.
- Source status is per workspace and source; a failed source must surface an error, not an empty success.

## Items and data

- Items are workspace-scoped and unique on `(workspace_id, keyword_key, canonical_url)`; trashed rows hold their slot.
- `archived_at` means archive; `deleted_at` means trash with 7-day retention in code; purge is irreversible.
- Effective source CHECK: youtube, gnews, tiktok, facebook, fbads, ttads, manual, gdelt. Metric CHECK: views, plays, likes.
- Collector records are separate from items, linked by `collector_item_links`; keywords union across links.
- Exports are permissioned by `exports.run`; share exports depend on the share's download setting.

## Sharing

- A share token is hashed, scoped to keywords, expiring in 3/7/15/30 days, revocable, and tracks views.
- A share is read-only; it must not expose workspace settings, members, or unrelated keywords.
- A share link is not a login and must not grant API access.

## AI and usage

- AI calls are capped at 20 per workspace per day across conclusion, content, and plan; the counter is a daily `usage` row.
- The quota is soft under concurrent requests; accepted.
- Live AI uses Gemini with a 15-second timeout, 12 items and 12 terms per prompt, and fixture/rule-based fallbacks.
- AI output is a draft; the product must not present it as verified fact or auto-publish it.
- Mockup never calls the AI provider; it serves fixtures.

## Variants and writability

- Only prod is writable. Mockup blocks writes and never opens Supabase. Live is retired except `/api/health`; rollback mode is read-only.
- The mockup uses fixed fixtures generated from a read-only snapshot; do not hand-edit the generated section.
- A push to `main` deploys all three Vercel projects; CI does not gate deployment.

## Data and security

- RLS scopes member reads to the active workspace; writes are split by permission; jobs, worker status, account invites, shares, device tables, and the usage RPC are service-role only.
- The service-role key, Gemini key, and provider secrets are server-only and never in `NEXT_PUBLIC_*`.
- The `thumbnails` bucket is private; access is folder-restricted by user and served via service role.
- The live anon read views are revoked; re-enabling them requires re-granting select and owner approval.

## Operational rules

- Never write to Supabase from tests or fixture generation; the Python tests force the JSON adapter.
- Migrations are append-only; never edit an applied migration.
- Do not delete `data/`, `sessions/`, or Supabase data without explicit confirmation.
- Keep the product manual; new schedulers, sources, dependencies, auth changes, or public exposure require owner approval.
