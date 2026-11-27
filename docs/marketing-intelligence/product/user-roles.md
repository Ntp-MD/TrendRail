# User Roles

## System roles

### Owner
- One per workspace; the account that created it or received a guarded transfer.
- Bypasses the permission catalog.
- Can manage roles, workspace settings, delete, transfer, members, invites, shares, sources, items, collections, and exports.
- Cannot be removed from the workspace; ownership transfer is explicit and guarded.
- Sees all workspace data and settings.

### Admin
- System role with all seven delegable permissions: view/manage items, run collections, manage sources, export, manage members, manage shares.
- Cannot manage roles, change workspace settings, delete, or transfer ownership.
- Intended for a trusted team lead or agency operator.

### Editor
- View and manage items, run collections, manage sources, export.
- Cannot manage members or shares.
- Intended for a content creator or researcher who works the evidence daily.

### Viewer
- View items only.
- Cannot collect, edit, archive, delete, export, manage sources, invite, or share.
- Intended for a client-side stakeholder who needs visibility inside the workspace.

### Custom roles
- Created by the owner; name 1-32 characters; cannot reuse owner/admin/editor/viewer names.
- May include any combination of the seven delegable permissions; owner-only permissions are rejected.
- Useful for a "content editor" who can manage items but not run collections, or an "analyst" who can view and export but not edit.

## Customer-facing roles (buyer map)

- **Owner/founder:** buys, owns the workspace, manages billing (when it exists), invites the team.
- **Marketing lead:** admin or editor; runs the monthly research and turns it into a plan.
- **Content creator:** editor or viewer; consumes evidence and drafts.
- **Agency account manager:** owner/admin of a client workspace; creates share links for the client.
- **Client stakeholder:** viewer or share-link recipient; does not need a seat.

## Permission matrix (list form)

- `items.view`: owner, admin, editor, viewer.
- `items.manage`: owner, admin, editor.
- `collect.run`: owner, admin, editor.
- `sources.manage`: owner, admin, editor.
- `exports.run`: owner, admin, editor.
- `members.manage`: owner, admin.
- `sharing.manage`: owner, admin.
- `roles.manage`: owner only.
- `workspace.settings`: owner only.
- `workspace.delete`: owner only.
- `workspace.transfer`: owner only.

## Role design observations

- The role model is stronger than the marketing story needs; it is a genuine differentiator for agencies and small teams.
- `sharing.manage` is admin-level, which fits an account manager but may be too broad for a junior editor.
- There is no client role inside a workspace; clients are share-link viewers, which is a lower-friction and safer design.
- There is no per-seat billing, so roles are a trust/security feature, not a revenue lever yet.
- A future "analyst" system role (view + export, no edit) is a plausible packaging tier; it is not implemented.

## Admin/operator roles (internal)

- **Owner/operator of the deployment:** Vercel/Supabase access, migrations, environment, workers.
- **Worker operator:** runs the Node/Python workers and browser sessions on a trusted machine.
- **Support:** needs read-only access to workspace data only with owner consent; no impersonation feature exists.

## Anti-roles

- A large PR/crisis team needing always-on monitoring and 24/7 alerts: the product has no scheduler or alerting.
- A data team needing API access, raw exports of everything, and custom dashboards: only CSV exports exist.
- A regulated enterprise needing SSO, audit export, data residency, and certification: none exist.
