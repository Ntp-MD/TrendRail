# Workspace multi-tenant plan

Status: **phases 1–5 implemented locally 2026-11-15 behind `WORKSPACES_ENABLED=0`; not
applied or deployed.** The owner-approved backup + apply window is still required; use the
[apply checklist](WORKSPACE-APPLY-CHECKLIST.md) when that window opens. Follow
[AGENTS.md](../../AGENTS.md).

## 1. Goal

Move TrendRail from a single-owner data bucket (`user_id` everywhere) to:

```
Account (auth user)
  └─ Workspace A        the data bucket: items, keyword profiles, jobs, sources, exports
        ├─ Owner        exactly one account
        ├─ Members      existing accounts invited with a workspace role
        └─ (optional)   client viewer / share link for read-only access
  └─ Workspace B        separate bucket, separate members
```

- An account can belong to many workspaces (own + invited).
- A workspace is the security and usage boundary; invitations only add existing accounts.
- New accounts are invite-only; the platform owner can generate account invite links.
- The locked-menu feature (Content Calendar, Reports) stays untouched.

## 2. Decisions already made by the owner

| ID | Decision | Answer |
|---|---|---|
| D1 | Invite scope | Workspace invites target **accounts that already exist** in the system; account invites are **email-locked** |
| D2 | Roles | **Custom roles per workspace**, from a fixed permission catalog; owner is immutable |
| D3 | Workspace owner | **Exactly one owner** per workspace; owner-only actions are listed in section 4 |
| D4 | Client sharing | **Revocable share links on prod** (chosen; details in sections 3/6); global public `live` data is retired |
| D5 | Quota/billing | **No paid plan in v1.** Per-account hard limits: **3 owned workspaces** and **2 memberships in other accounts' workspaces** (own workspaces do not count) |
| D6 | Invite system | Owner can **generate an invite link, then copy/send it**; accounts are invite-only; pending invites do not consume slots |
| D7 | Archive | Archiving a workspace **frees the owner's 3-slot allowance immediately**; restore is blocked while at the cap |

## 3. D4 recommendation and D5 decision

### D4 — Sharing (decided: revocable share links on prod; retire the global `live` bucket)

1. **Client share link (primary)**: the workspace owner clicks “แชร์ให้ลูกค้า”, chooses an
   optional keyword scope, expiry **3 / 7 / 15 / 30 days (owner selects)**, and whether the
   client may download CSV/PDF. The result is an unlisted read-only URL; no client account is
   needed. The owner can revoke it at any time.
2. **Viewer membership (secondary)**: an existing account can be invited as a read-only
   member (login required) for recurring clients or internal stakeholders.

**Where it runs:** every share link is served by the **prod deployment** at
`GET /share/[token]` (server-side data access, no auth, `noindex`, rate-limited), because the
`live` deployment must never receive the service role key. The current global `live` data
bucket is retired for workspace data after this ships; the `trendrail-live` project becomes a
redirect/landing target (or is removed after the owner confirms). The mockup stays separate.
`/live/summary` + `LIVE_CLIENT_*` are kept as a legacy path only during migration, then
deleted once the workspace share links and the first client are live.

Security requirements: random token stored hashed, one workspace + optional keyword scope,
expiry, download toggle, revocation, `noindex`, rate-limit, no write paths, no owner
diagnostics.

### D5 — Limits (decided: no paid plan; account-level workspace caps)

No subscription or payment integration in v1. Limits are per **account**, not per seat:

| Limit | Value | Counting rule |
|---|---|---|
| Owned workspaces | **3** | workspaces where `owner_id = account` and `deleted_at is null` |
| Memberships in other accounts' workspaces | **2** | active `workspace_members` rows where the workspace owner is someone else |
| Memberships in own workspaces | not limited by the 2 | an owner is implicit owner-member of their own workspaces |

So one account can be in at most **5 workspaces total** (3 owned + 2 invited). Used slots are
freed when a workspace is archived/deleted or when the account leaves/is removed from an
invited workspace.

Enforcement rules:

- Creating the 4th owned workspace returns a clear “3/3 workspaces used” message.
- Accepting a third membership in someone else's workspace returns “2/2 shared workspaces
  used”; the invite stays valid until it expires/revoked, and the user can leave another
  workspace then retry.
- Enforce in the database transaction (function/trigger) that creates a workspace or accepts
  an invite, not only in the UI, so two concurrent requests cannot exceed the caps.
- v1 limits are config constants (`MAX_OWNED_WORKSPACES=3`, `MAX_MEMBER_WORKSPACES=2`) with
  a future per-account override table; no billing changes are needed to move later.
- Settings shows usage (“2/3 owned · 1/2 shared”) and the reason a create/invite is blocked.

## 4. Roles and permissions (custom roles, fixed catalog)

The permission catalog is code-defined (small, reviewable); a workspace role is a named
subset of it. `owner` is implicit and immutable.

| Permission | What it allows |
|---|---|
| `items.view` | read items/terms/ideas in the workspace |
| `items.manage` | create/edit/archive/trash/restore items |
| `collect.run` | enqueue fetch/collect jobs and cancel own workspace jobs |
| `sources.manage` | manage keyword profiles/source selection |
| `exports.run` | CSV/JSON/AI export |
| `members.manage` | invite/remove editors/viewers and assign non-owner roles |
| `roles.manage` | create/edit/delete custom roles (**owner only**) |
| `sharing.manage` | create/revoke client share links |
| `workspace.settings` | rename/branding workspace settings (**owner only**) |
| `workspace.delete` | archive/delete workspace (**owner only**) |
| `workspace.transfer` | transfer ownership (**owner only**, future action) |

Owner-only by definition: `roles.manage`, `workspace.settings`, `workspace.delete`,
`workspace.transfer`, billing/limits (future), and removing/demoting an admin. Admins may
manage members (except admins/owner) and share links; editors collect and manage items;
viewers are read-only and cannot download unless the owner enabled downloads on a share link.

Default roles seeded per workspace: `admin` (everything except owner-only), `editor`
(items/collect), `viewer` (read-only). Custom roles only choose from the catalog. Owner UI
validates names, prevents editing owner, and blocks deleting roles in use.

## 5. Data model

New tables (illustrative; exact SQL lands in a migration after approval):

```
workspaces(
  id uuid pk, name text, slug text unique, owner_id uuid references auth.users,
  settings jsonb, created_at, deleted_at
)
workspace_members(
  workspace_id uuid, user_id uuid, role_id uuid,
  status text, invited_by uuid, joined_at, pk(workspace_id,user_id)
)
workspace_roles(
  id uuid pk, workspace_id uuid, name text, permissions text[],
  is_system bool, created_at, unique(workspace_id,name)
)
workspace_invites(
  id uuid pk, workspace_id uuid, role_id uuid, token_hash text unique,
  email text null, created_by uuid, expires_at, used_at null, revoked_at null
)
account_invites(   -- platform-level, owner-only signup
  id uuid pk, token_hash text unique, email text null,
  created_by uuid, expires_at, used_at null, revoked_at null
)
```

Existing data tables gain `workspace_id uuid not null references workspaces(id)`:
`items`, `profiles`, `jobs`, `collector_state`, and any workspace-scoped exports/audits.
Unique keys become workspace-scoped, e.g. the intended
`(workspace_id, keyword_key, canonical_url)` and `(workspace_id, keyword)` for profiles.

RLS/limit helpers:

```
is_workspace_member(workspace_id uuid) returns bool   -- security definer, stable
has_workspace_permission(workspace_id uuid, permission text) returns bool
assert_account_workspace_limits(user_id uuid)         -- called transactionally by the
                                                      -- workspace-create and invite-accept RPCs
```

Limits are enforced in SQL (table counts inside the create/accept transaction), so concurrent
requests cannot exceed the 3-owned / 2-shared caps. No extra limit table is required in v1.

Every workspace table policy: members can `select`; write policies require the matching
permission; owner bypasses through membership role. `service_role` keeps worker/server
access. No cross-workspace joins are exposed to `anon`.

## 6. Sharing and public surfaces

- New route `GET /share/[token]` (server-rendered, public, no auth): resolves the hashed
  token to workspace + scope, renders the existing client summary component, logs a
  first-party view counter, and returns 404 for invalid/expired/revoked tokens.
- **Runs on the prod deployment only** (server-side data access). The `live` project never
  gets the service role key.
- Each link stores: workspace, optional keyword scope, `expires_at` chosen from
  **3 / 7 / 15 / 30 days**, `allow_downloads` boolean, `created_by`, `revoked_at`.
  Print/PDF is always allowed; CSV download only when `allow_downloads` is true.
- Revocation is immediate; invalid/expired/revoked links return 404; responses are
  `noindex`; requests are rate-limited.
- Existing `/live/summary` + `LIVE_CLIENT_*` are a **legacy path only** during migration;
  delete after the workspace share links replace them.
- The global public `live` data bucket is retired: `trendrail-live` becomes a
  redirect/landing target (or is removed after the owner confirms). The mockup remains the
  only public demo. Read-only views can stay in the DB for future token-scoped serving.

## 7. Invite flows

### 7.1 Account invite (platform level, owner-only)

Needed because signup is invite-only and workspace invites require an existing account.

- Owner opens “Invite account” in platform settings, enters the invitee email (required —
  account invites are **email-locked**), chooses expiry (default 7 days; 3/7/15/30 options),
  generates a token link, copies/sends it manually.
- `/join/[token]`: if no account, shows the signup form with the email locked; after signup
  the account is created and logged in. Single-use; expired/revoked links fail closed.
- Email sending is not required for v1 (no new dependency); a later phase can send the link
  through Supabase Auth or a transactional email provider.

### 7.2 Workspace invite (owner or `members.manage`)

- Pick a role, expiry (default 7 days; 3/7/15/30 options), and optionally lock the invite to
  an email; generate a link and copy/send it.
- Existing accounts only: `/workspace-invite/[token]` requires login; if the current account
  differs from the email lock, reject. Accept inserts `workspace_members` and enforces the
  **2 shared-workspace** cap transactionally.
- **Pending invites do not consume a slot**; only accepted memberships count.
- Owner can revoke pending invites and remove members; removing a member does not delete
  their account or other workspaces.
- Audit rows record created/used/revoked/removed with actor + time.

## 8. Application changes

1. **Workspace context**: active workspace stored in the URL (`?workspace=`) and a cookie
   fallback; every data query/action takes `workspace_id`; workspace switcher in the shell.
2. **Auth gate**: replace `canAccess` owner-only with membership check; platform owner keeps
   account-invite rights. Keep Vercel variant rules (`live` GET-only, mockup no network).
3. **Settings**: new sections for workspace, members, roles, invites, sharing; usage/limits.
4. **Collectors/worker**: jobs and `collector_state` scoped by workspace; worker claims jobs
   with workspace context; per-workspace session directories on the owner PC; never store
   session cookies in the web client.
5. **Exports/live**: exports scoped to the active workspace; share route replaces the global
   client summary env whitelist.
6. **Tests**: unit tests for permissions/token parsing; SQL/RLS isolation tests with two
   accounts and two workspaces (read/write must fail cross-workspace); limit tests (4th owned
   workspace and 3rd shared membership rejected, leaving/archive frees a slot, concurrent
   create/accept cannot exceed the cap); E2E two-account smoke.

## 9. Migration and rollout phases

| Phase | Work | Exit criteria |
|---|---|---|
| 0 | Approve this plan + decisions (D1–D7, share links, live retirement, limits) | ✅ decisions locked 2026-11-15 |
| 1 | Migration: new tables + `workspace_id` nullable, backfill default workspace per existing owner, indexes, RLS helpers; backup first | backfill counts match; rollback rehearsal done |
| 2 | Enforce `workspace_id NOT NULL`, switch RLS; deploy new app reading workspace context | owner sees identical data; no 500s; two-workspace isolation tests pass |
| 3 | Members/roles UI + workspace invites + account invites/signup | invite → accept → correct role; revoke works |
| 4 | Collectors/worker scoping + account limits enforcement | jobs visible only in their workspace; 4th owned workspace and 3rd shared membership are rejected transactionally |
| 5 | Share links + client view migration; decide `live` fate | token link works/revokes; old env path still works until switched |
| 6 | Hardening: audit, rate limits, exports, docs, rollout | security checklist + E2E green |

Migration rules: append-only migration files; backup before backfill; never delete the old
`user_id` columns in the same release; keep a compatibility window until the new code is
verified. Writing the migration and backfill script is approved; **applying it to the
production Supabase project requires a fresh backup and a short owner-approved apply window.**

## 10. Resolved implementation choices (no blocking questions)

| Item | Decision |
|---|---|
| Account invites | Invite-only signup; account invite links are email-locked |
| Workspace invites | Existing accounts only; optional email lock; 3/7/15/30-day expiry, default 7 |
| Share links | Token only (no passcode) in v1; 3/7/15/30-day expiry chosen by the sharer; print/PDF always, CSV only when the sharer enables downloads |
| Live deployment | Global public data bucket retired; prod `/share/[token]` is the client surface; `trendrail-live` becomes redirect/landing or is removed later |
| Workspace deletion | v1 = archive/restore only (archive frees the owner slot); permanent delete and owner transfer are deferred |
| Owner-only permissions | roles.manage, workspace.settings, workspace.delete, workspace.transfer, billing/limits (future); admins manage members and shares |
| Limits | 3 owned workspaces, 2 invited memberships per account, enforced in SQL transactions; pending invites do not count |

## 11. Implementation status

- **Phase 0:** complete (decisions D1–D7 locked, plan updated 2026-11-15).
- **Phase 1 (in review):** permission catalog/default roles, account workspace limits, share
  expiry/download helpers and opaque-token hashing landed with unit tests
  (`apps/web/lib/workspaces/*`, `tests/workspace_foundation.test.cjs`). The draft append-only
  migration (`supabase/migrations/20261115000000_workspaces.sql`) now contains the tables,
  backfill, RLS/permission helpers, owner/member guards, limits triggers, indexes, and pre/post
  checks, with a static migration guard (`tests/workspace_migration.test.cjs`). Next: review
  and rehearse the migration, then apply only after a fresh backup + owner-approved window and
  in the same release as the Phase 2 app code.
- **Phase 2 (flag-gated, in review):** `WORKSPACES_ENABLED=1` enables the workspace context
  (cookie-selected membership with role permissions), a topbar workspace switcher, workspace
  scoping for item/profile/source/job/freshness/count reads, workspace-scoped item/profile
  writes with the new upsert conflict target, and permission checks on item/source/collect/
  export actions. The proxy admits active workspace members instead of only the email
  allowlist when the flag is on. Still missing for Phase 2 closure: a workspace-switcher
  request-level test, job/API permission polish, and the collector/worker scoping that lands
  in Phase 4. The flag stays `0` until the migration is applied and the remaining code is ready.
- **Phase 3 (flag-gated, in progress):** Settings now has members/roles/custom-role
  management and workspace/account invite generation, `/live/join/[token]` accepts an existing
  account's workspace invite, and `/join/[token]` handles the email-locked invite-only signup.
  Pure invite-state tests and proxy tests for the public join path are in place. Account
  signup lands on `/welcome` (a fresh account has no membership yet), then the owner sends a
  separate workspace invite. Remaining: invite UI/admin flow tests, current-actor audit
  (created_by), and the owner-only/platform owner review before enabling the flag.
- **Phase 4 (flag-gated, starting):** Settings now has a workspace manager with the live
  **3 owned / 2 shared** usage summary, safe create (slot-checked, sets the active cookie),
  archive (frees the owner slot immediately), and restore (blocked at the cap). Workspace
  invite `created_by` now records the acting account instead of the owner. The Python
  collector path now carries a per-job workspace scope (`SUPABASE_WORKSPACE_ID`):
  `db.workspace_id()/workspace_filter()/scope_conflict()` swap `user_id` for `workspace_id`
  in rows, filters and upsert keys; `store.py` writes/updates are scoped; the collector worker
  sets the scope from the claimed job and restores it afterwards; the legacy TS worker passes
  `workspace_id` to the local API. Still to do: the backend API must adopt that scope per
  request (legacy fetch/refresh path), plus worker/API tests and the apply rehearsal.
- **Phase 5 (flag-gated, implemented in code):** `supabase/migrations/20261115000100_workspace_shares.sql`
  adds hashed-token share links (workspace, optional keyword scope, expiry, download toggle,
  revoke, view count). Settings can create/revoke links; the public prod route
  `/share/[token]` renders the client summary with `noindex`, and `/api/share/[token]/export`
  serves CSV only when downloads are enabled. Proxy keeps share URLs public in prod and
  redirects them on live/mockup. The live retiral switch (`LIVE_RETIRED=1` + `/retired`
  landing) is implemented but not activated. Still to do: deployed end-to-end smoke after the
  migration/apply and turning the switch on.
- **Phase 6 (hardening, owner-gated):** added `scripts/verify_workspaces.py --strict`
  (read-only post-migration invariants: null workspace ids, owner/shared caps, single owner,
  owner-only permissions, hashed tokens) with unit tests, and the
  [apply/go-live checklist](WORKSPACE-APPLY-CHECKLIST.md) covering backup, preflight,
  migration order, two-account smoke, share-link/limit checks, live retiral and rollback.
  The deployed E2E/smoke steps remain blocked on the owner-approved backup + apply window.
- **No migration has been applied and no workspace feature has been deployed.** The code is
  complete locally behind `WORKSPACES_ENABLED=0`; `LIVE_RETIRED=0`.

## 12. Explicitly out of scope

- Locked menus (Content Calendar, Reports) — untouched.
- Payments/subscription provider integration in v1 (limits can be enforced without billing).
- Changing the collector framework or source list.
- Reworking the mockup demo beyond workspace-aware labels.
- Permanent workspace delete/owner transfer and client passcodes (deferred).

No schema or production data has been changed by this document.

