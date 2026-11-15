# Workspace multi-tenant plan

Status: **draft for approval, 2026-11-15**. No schema, auth, RLS, worker, or deployment
changes until this plan and the decisions below are approved. Follow
[AGENTS.md](../../AGENTS.md) for approvals and verification.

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
| D1 | Invite scope | Workspace invites target **accounts that already exist** in the system |
| D2 | Roles | **Custom roles per workspace**, from a fixed permission catalog |
| D3 | Workspace owner | **Exactly one owner** per workspace |
| D4 | Client sharing | See recommendation in section 6 |
| D5 | Quota/billing | **No paid plan in v1.** Per-account hard limits: **3 owned workspaces** and **2 memberships in other accounts' workspaces** (own workspaces do not count) |
| D6 | Invite system | Owner can **generate an invite link, then copy/send it**; accounts are invite-only |

## 3. D4 recommendation and D5 decision

### D4 — Sharing (recommended: revocable share links + optional viewer membership)

Use two mechanisms for different audiences:

1. **Client share link (primary)**: the workspace owner clicks “แชร์ให้ลูกค้า”, chooses
   optional keyword scope, expiry (7/30 days or none), then gets an unlisted read-only URL.
   No client account needed. The link can be revoked; every view is an anonymous read of the
   same workspace snapshot/scope.
2. **Viewer membership (secondary)**: an existing account can be invited as a read-only
   member (login required) for recurring clients or internal stakeholders.

Why: clients usually do not want another account, links are easy to send in LINE/email, and
revocation is a single button. A global public `live` bucket does not scale to multiple
workspaces; it becomes either legacy or a per-workspace opt-in share.

Security requirements for share links: random token (stored hashed), single workspace +
scope, optional expiry, revocable, `noindex`, rate-limited, no write paths, no owner
diagnostics. Print/PDF stays.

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
| `members.manage` | invite/remove members and assign roles (owner only can manage roles) |
| `roles.manage` | create/edit custom roles (owner only) |
| `sharing.manage` | create/revoke client share links |
| `workspace.manage` | rename workspace and workspace settings (owner only for delete/transfer) |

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
- Where it runs: **prod deployment** (has server-side data access) is recommended first;
  the `live` Vercel project can later move to a security-definer SQL function if anonymous
  DB access is required. Do not put a service role key in the `live` project.
- Existing `/live/summary` + `LIVE_CLIENT_*` env vars become legacy: replaced by workspace
  share links. Migration keeps them working until the owner flips the workspace switch.
- `live` deployment (current global read-only bucket) becomes either an opt-in public
  workspace view or is retired after the share links ship. This needs a separate decision.

## 7. Invite flows

### 7.1 Account invite (platform level, owner-only)

Needed because signup is invite-only and workspace invites require an existing account.

- Owner opens “Invite account” in platform settings, optionally enters the invitee email,
  chooses expiry (default 7 days), generates a token link, copies/sends it manually.
- `/join/[token]`: if no account, shows the signup form (email locked if the invite names
  one); after signup the account is created and logged in. Single-use; expired/revoked links
  fail closed.
- Email sending is not required for v1 (no new dependency); a later phase can send the link
  through Supabase Auth or a transactional email provider.

### 7.2 Workspace invite (owner or `members.manage`)

- Pick a role, optional email restriction, expiry; generate a link and copy/send it.
- Existing accounts only: `/workspace-invite/[token]` requires login; if the current account
  differs from the email lock, reject. Accept inserts `workspace_members`.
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
| 0 | Approve this plan + decisions (D4/D5, account-invite policy, live deployment fate) | signed-off plan |
| 1 | Migration: new tables + `workspace_id` nullable, backfill default workspace per existing owner, indexes, RLS helpers; backup first | backfill counts match; rollback rehearsal done |
| 2 | Enforce `workspace_id NOT NULL`, switch RLS; deploy new app reading workspace context | owner sees identical data; no 500s; two-workspace isolation tests pass |
| 3 | Members/roles UI + workspace invites + account invites/signup | invite → accept → correct role; revoke works |
| 4 | Collectors/worker scoping + account limits enforcement | jobs visible only in their workspace; 4th owned workspace and 3rd shared membership are rejected transactionally |
| 5 | Share links + client view migration; decide `live` fate | token link works/revokes; old env path still works until switched |
| 6 | Hardening: audit, rate limits, exports, docs, rollout | security checklist + E2E green |

Migration rules: append-only migration files; backup before backfill; never delete the old
`user_id` columns in the same release; keep a compatibility window until the new code is
verified. This plan does not authorize a migration yet.

## 10. Open questions before Phase 1

1. Account invites: should **all** new accounts require an account invite (invite-only signup
   confirmed), and should invites be email-locked or open links?
2. Do we need workspace **delete/transfer/export** in v1, or owner-only “archive workspace”
   first?
3. Share links: need passcode, expiry default, and whether client can download CSV/PDF in v1.
4. Does archiving a workspace immediately free the owner's 3-slot allowance, or only permanent
   deletion? (Recommendation: archiving frees the slot, restoring is blocked while at the cap.)
5. What happens to the current `live` deployment and `LIVE_CLIENT_*` env config after share
   links ship?
6. Custom roles: any permissions that must stay owner-only besides delete/transfer/billing?

## 11. Explicitly out of scope

- Locked menus (Content Calendar, Reports) — untouched.
- Payments/subscription provider integration in v1 (limits can be enforced without billing).
- Changing the collector framework or source list.
- Reworking the mockup demo beyond workspace-aware labels.

No code or schema changes have been made by this document.
