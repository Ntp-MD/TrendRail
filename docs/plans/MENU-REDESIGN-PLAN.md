# Menu redesign — stable URLs and focused settings

Status: **SHIPPED AND CLOSED (2026-11-17).** P1 grouped the sidebar and mobile bar (Overview,
Research, Collection, More), added Trash discovery, removed the prod roadmap teasers and shipped
the mobile Research/More disclosures. P2 added the stable `?section=` Settings resolver with the
legacy fallback, focused section reads, Workspace/Share split, section-aware titles, focused
links, workspace-switch section preservation, Collection local navigation and the mobile section
active state. P3 reconciled the copy and ran the gates: 240-check EN/TH browser matrix, generated
link/password-reset/Collection checks and the owner/editor/viewer/custom role matrix on a
production build. No open register exists; the rest of this document stays as the design
reference.

Goal: make daily research easy to reach, split Settings by task, and reuse the working routes,
actions and permissions. Navigation grouping does not require pathname changes.

## 0. Scope and constraints

- Keep existing pathnames, including item edit, Sources, Settings and public invite/share URLs.
  No `/research/*` or `/library/*` route migration in this release.
- Reuse the existing stack, services and action modules. No dependency, DB table, RLS, storage,
  HTTP API contract or collector-integration change.
- Keep variants separate: mockup serves `/` and implemented `/live/*` review pages from
  fixtures, without login or Supabase/worker calls; prod serves real data and writes.
  Live stays retired with `LIVE_RETIRED=1`, `/retired` and healthy `/api/health`.
- Workspace mutations retain `assertWritable()`, the existing permission/ownership checks and
  workspace/user scoping. Personal password/preferences retain their account-session rules.
  `isWritable()` identifies the prod variant; it does not grant a member permission.
- Preserve the membership gate, server-only service key, manual collection, Undo flow and
  confirmation on permanent deletion. No new destructive action.
- Keep Ads top-level and workspace-wide, badges workspace-wide, and sign out in the account
  menu. Magic-link login remains disabled.
- Remove prod's locked roadmap teasers. Mockup's `/` demo keeps its independent navigation
  and fixtures; it does not need menu parity. Its implemented `/live/*` fixture pages reuse
  the shared shell, so smoke those pages with the same navigation changes and no write controls.
- New feature work listed in §8 is outside the navigation/extraction scope.

## 1. Navigation hierarchy

| Placement | Contents | Destination / behavior |
|---|---|---|
| Primary | Overview | `/live`; Search Now stays here |
| Research group | Items, Terms, Ideas | Existing `/live/items`, `/live/terms`, `/live/ideas` |
| Primary | Ads | `/live/ads`; explicitly workspace-wide |
| Collection | Profiles / Sources / Jobs | One primary entry; local navigation between the three views |
| Library group | Archive, Trash | Existing `/live/archive`, `/live/trash` |
| Workspace menu | Share, Data tools, Workspace management | Focused Settings views; visibility follows §5 |
| Avatar menu | Account, preferences, sign out | Focused Account view; retain existing theme/language controls |

Saved views stay inline beside research filters. CSV and analysis export controls stay beside
the filtered results; do not introduce a dedicated saved-view manager or Exports page.

Collection local navigation uses real links in a labelled `nav` with `aria-current`. These are
page transitions, so do not add ARIA tab roles without their full keyboard behavior. The
Collection primary entry targets Profiles for `sources.manage` or `collect.run` users;
otherwise it targets Sources. Sources remains available to eligible read-only members.
This is the P2 target behavior. During P1, Collection links to the working `/live/sources`
page for everyone; do not publish focused Profiles/Jobs links before their P2 views exist.

Mobile has Overview, Research, Collection and More. Research discloses Items/Terms/Ideas; More
contains Ads, Library and the permitted workspace utilities. Keep Account in the avatar menu.
Use visible focus, targets of at least 44px, keyboard activation, Escape and focus return for
disclosures. Avoid document overflow; keep the active destination identifiable after reload,
Back/Forward, section changes and item editing.

## 2. Stable URLs and focused Settings views

The section query is new presentation behavior, not a new API or authorization boundary.
Implement each view before linking to it.

| Surface | Canonical URL after extraction |
|---|---|
| Overview | `/live` |
| Research / Items and editor | `/live/items`, `/live/items/[id]/edit` |
| Research / Terms and Ideas | `/live/terms`, `/live/ideas` |
| Ads | `/live/ads` |
| Library / Archive and Trash | `/live/archive`, `/live/trash` |
| Collection / Profiles | `/live/settings?section=profiles` |
| Collection / Sources | `/live/sources` |
| Collection / Jobs | `/live/settings?section=jobs` |
| Workspace / Share | `/live/settings?section=share` |
| Workspace / Data tools | `/live/settings?section=data` |
| Workspace management | `/live/settings?section=workspace` |
| Account | `/live/settings?section=account` |
| Compatibility Settings | `/live/settings`; legacy full-page fallback |
| Public/proxy-sensitive routes | `/share/[token]`, `/join/[token]`, `/join/[token]/complete`, `/privacy`, `/retired`, `/login`, `/api/*` unchanged |
| Workspace invite acceptance | `/live/join/[token]` unchanged, outside the normal shell |

Only allow `account | workspace | share | data | profiles | jobs` as section values. Resolve
a valid explicit section first; otherwise infer the section from recognized legacy response
flags in the order shown below. With no recognized flags, render the existing full Settings
fallback. Unknown section values must never select arbitrary components or bypass a gate.

| Legacy response flags | Focused consumer |
|---|---|
| `passwordSet`, `passwordError` | Account password feedback |
| `workspaceInvite`, `accountInvite`, `workspaceError`, `workspaceArchived`, `workspaceRestored` | Workspace and the matching generated-link/feedback card |
| `shareLink` | Share and the generated public link |
| `collect`, `cancel`, `error=job` | Jobs and queued/cancel/error feedback |

Existing action redirects can stay unchanged: the resolver consumes their current flags.
Preserve generated token values through resolution; never carry them into ordinary menu,
local-navigation, export or workspace-switch links. New links start from a clean URL.

Fragments never reach the server. Keep the legacy full-page fallback and its `#account`,
`#password`, `#workspace-manager`, `#workspace-members`, `#workspace-roles`,
`#workspace-shares` and `#account-invites` targets. A bare Settings bookmark with one of
these fragments must still render its target. New links specify the section, optionally
followed by the matching fragment. Do not replace the bare fallback with Account-only content.

## 3. Surfaces and existing feature contracts

### 3.1 Overview and Research

Keep the current Overview, Items, Terms and Ideas surfaces and their shared research scope.
Do not add cards merely to populate the new menu hierarchy. Search Now remains on Overview;
item filters remain in the existing Items form, without a second keyword/date toolbar.

- `getSummary({q, keywords, days})` provides the active total and a score-ranked sample of up
  to 3,000 rows for source counts, metrics and term analysis. Show sampling honestly.
- `Bars` shows source counts. The existing `LineChart` is ranked reach distribution, not
  daily activity. `termTrends` compares word counts across current/previous windows; it does
  not return a dated series. Ideas currently use top scored items per keyword.
- Summary rows omit dates, IDs and URLs; they cannot supply a reliable recent-items table,
  dated chart or linked new-since list without a separately defined read change.
- If recent rows are added later, the valid call is
  `queryItems({pageSize:20, sort:"created_at", dir:"desc", ...filters})`, not `limit:20`.
  Summary `days` filters `created_at`; Items `from/to` filters `published`. Exact date-scope
  parity needs an explicit internal read decision before claiming the views match.
- Item actions are `createItem`, `updateItem`, `archiveItem`, `bulkArchive`, `deleteItem`,
  `bulkDelete`, `bulkMove`, `restoreItem`, `restoreItems` and `purgeItem`.
  Keep their gates, validation, errors, toast and Undo behavior.

### 3.2 Ads and Library

- Ads keeps the FB Ads / TikTok Ads table and freshness information, without research scope.
- Archive uses `queryItems({state:"archived"})`; `restoreItem` restores to active,
  `deleteItem` moves to Trash with Undo.
- Trash uses `queryItems({state:"trash"})`; `restoreItems` clears both archive and trash
  state. `purgeItem` is permanent, requires confirmation and has no Undo.
- Preserve URL pagination and the existing seven-day retention notice. Do not add a scheduler
  or promise timed deletion independent of the existing backend retention behavior.
- Keep the current badge shape; adding a Trash count is separate work.

### 3.3 Collection

Render the same local Profiles/Sources/Jobs navigation on all three views.

| View | Reuse | Limits to state plainly |
|---|---|---|
| Profiles | `listProfiles`, `createProfile`, `deleteProfile`, `collectProfile` | Save creates/replaces by workspace and name; no ID-based rename/edit promise |
| Sources | `getSourceStatus`, `getCollectorStats`, `sourceHealth`, `SOURCE_ROADMAP` | Keep source health, roadmap and local-session/operator notes in-page |
| Jobs | `getActiveJob`, `listCollectJobs`, `cancelJob`, `cancelActiveJob` | One active job of any kind, plus explicitly labelled recent collection jobs; collect-only cancel |

Collect uses profile keywords and `COLLECT_CONNECTORS`; profile source selections do not
control this action. Do not imply otherwise or change the collector integration. The queued
payload's `dry_run:true` is not a read-only guarantee: the Python worker derives write mode
from `COLLECTOR_WRITE_ENABLED`. Keep both collection pipelines manual:

- Search Now: `enqueueFetch` → `createFetchJob` → Node worker → local `POST /api/fetch`.
- Collect: `collectProfile` → `createCollectJob` → Python collector worker.

Recent collection jobs do not include completed fetch/refresh jobs. Do not show generic cancel
or retry controls that the existing actions cannot perform.

### 3.4 Share, Workspace and Account

- Share has the existing create/list/revoke interface, expiry choices 3/7/15/30 days, optional
  keyword scope and optional CSV. Bind forms to gated `createShareLink` / `revokeShareLink`
  actions, not directly to the underlying `createWorkspaceShare` / `revokeWorkspaceShare`
  service helpers. Check permission before reading management data too.
- Workspace retains creation/selection/leave/archive/restore, members, invitations and role
  management. Keep limits of 3 owned / 2 shared / 5 total and the existing lifecycle checks.
  Platform account invites remain a distinct, platform-owner-only card.
- Keep token hashing, revocation, expiry, single-use invitation handling and first-email binding.
  Public share resolution continues to use the explicit workspace from the hashed token lookup.
- Account retains verified identity display, password update, language, theme and privacy.
  Identity fields are read-only; this is not a new profile-edit feature. A viewer may change
  personal settings without workspace management permission. Preserve the existing prod
  login/membership gate; do not add an access bypass.
- Focused sections fetch/render only their own data. Account must not load summary, jobs,
  members, share links or invitations. Preserve the legacy fallback with the same section
  components; do not duplicate page bodies or hide all sections with CSS.

### 3.5 Data tools

Put this view under workspace utilities, alongside contextual exports on research pages.
Separate export/import from the existing permanent-prune control.

| Control | Existing contract |
|---|---|
| Active-items JSON export | `/api/export`; one response requesting 3,000 active rows, possibly lower under the server cap; ignores research query filters |
| Items CSV | `/api/export/items`; paginated active-item export with supported filters |
| Analysis CSV/guide | `/api/export/analysis`; 10,000-row cap |
| Import items JSON | Existing `importItems`; do not promise backup/restore round-trip |
| Prune old items | Existing `pruneOld`; permanent published-before-cutoff deletion of YouTube/GNews/TikTok rows, including qualifying archive/trash rows; ads excluded, no Undo |

Call the JSON download an active-items export, not a full backup. It omits bodies, archived/
trashed items and other workspace tables. Import expects `asset`, while the export projects
`asset_path`; import also retains its older keyword conflict target. Moving the UI does not
repair these limitations. Full logical backups remain the separate operator workflow in
[DEPLOY.md](../DEPLOY.md).

Keep confirmations and show the prune scope accurately. Do not execute import/prune/purge
against user data as part of implementation or verification without the required authorization.

## 4. Shell, URL state and compatibility wiring

| Area | Required behavior |
|---|---|
| Sidebar / MobileNav | Research and Library grouping; Collection active on Sources and Settings Profiles/Jobs; edit route keeps Items active; no prod locked teasers |
| PageTitle | Read the resolved Settings section, not pathname alone; bare fallback remains Settings |
| Research navigation | Carry `keyword/days/profile` between Overview, Items, Terms and Ideas only; retain Items-specific filters in its existing URL/form |
| Ads / utilities | Do not inherit research scope; admin/account links use clean section URLs |
| Workspace switching | Preserve only a valid Settings `section` alongside the pathname; clear profile/keyword filters, generated tokens and response flags |
| UserMenu / WorkspaceSwitcher / Onboarding | Link to focused sections once available; keep legacy anchors usable |
| Job feedback | Collect completion links to `/live/settings?section=jobs`; refresh feedback keeps `/live/items`; Search Now keeps its existing scoped destination |
| Toast / progress | Keep flash cookie consumption, Undo and existing job progress/cancel behavior; presentation permission is separate from prod writability |
| I18n / appearance | Keep English-first EN/TH support and light/dark tokens from Next CSS; the Starbucks material in DESIGN.md is mood reference |

The mobile active-state update must respond to section-only changes, not just pathname.
Use the same resolved section for title, body and navigation so response-flag URLs agree.

Keep server-action modules at their current paths. Relevant ownership:
`live/actions.ts` owns Search Now; `items/actions.ts` owns item mutations;
`items/refresh-action.ts` owns refresh; `settings/actions.ts` owns password, profiles,
collect/cancel, import/prune; `workspace-admin-actions.ts` owns workspace/share/invite
mutations; `workspace-actions.ts` owns selection; `auth/actions.ts` owns sign out.

Existing action redirect destinations, password-reset callback `next=/live/settings` and
`revalidatePath` pathname strings can remain. Query-selected views share the existing Settings
pathname. Preserve each legacy response consumer in §2; no broad string replacement is needed.

Proxy matcher and pathname guards need no expansion. Keep public share/invite exemptions and
the authenticated nonmember exception for `/live/join/[token]`. If rollback read-only live is
tested, Settings stays blocked and Sources must not advertise unavailable Profiles/Jobs links.
Do not change environment flags to perform these checks on deployed projects.

## 5. Permission and visibility matrix

Use existing server checks for enforcement and matching UI checks for discovery. A section
query never grants a permission. Test direct URLs and action calls as well as visible controls.

| Operation / control | Existing authority to preserve |
|---|---|
| Read research, Ads, Archive/Trash, Sources, Profiles and Jobs | Existing eligible membership and scoped-read rules; mutation controls use the separate gates below |
| Item create/edit/archive/trash/restore/purge/move | `items.manage` |
| Import / prune | `items.manage`; permanent-prune confirmation |
| Profile create/delete | `sources.manage` |
| Collect / collect cancellation | `collect.run` |
| JSON / CSV / analysis export | `exports.run` |
| Share management and management-data reads | `sharing.manage` or workspace owner |
| Invite/revoke/remove members, assign ordinary roles | `members.manage`; preserve extra owner checks for admin membership |
| Create/delete workspace role definitions | Workspace owner |
| Create workspace | Authenticated account, current context and existing slot limits |
| Leave workspace | The account's non-owner membership |
| Archive / restore workspace | Matching authenticated owner and existing lifecycle/last-workspace checks |
| Account invitations | Platform owner via `requirePlatformOwner()`; workspace ownership is insufficient |
| Personal password / language / theme | Own verified account/session; no workspace write permission required |

Show Data tools when the account can export or manage items; gate each control separately.
Workspace management remains discoverable for permitted personal lifecycle operations even when
member/role administration is unavailable. Keep Profiles readable for eligible members who can
collect but cannot manage profiles. Keep Account separate from Workspace.

## 6. Implementation phases

These phases describe future work, not an assigned task list. P1 shipped 2026-11-17; P2–P3
remain, tracked in the single remaining-work register. Close shipped/declined entries in the
same change that touches them.

| Phase | Complete slice | Observable exit check |
|---|---|---|
| P1 | Group current navigation, add Trash discovery, remove prod teasers and implement mobile disclosures using working URLs only — **shipped 2026-11-17** | Existing routes remain reachable; active state includes editor; scope policy and touched-surface permission checks pass; mobile/keyboard checks pass |
| P2 | Extract focused Settings sections, resolver/fallback, Collection local navigation, workspace utilities and query-aware shell feedback together | Every new section has its complete UI, reads, gated actions and feedback; legacy flags/anchors/reset return work; workspace switch preserves section and clears transient state |
| P3 | Final regression, precise data/collector/export copy and docs/register reconciliation | Research and item lifecycle checks pass; export/collection limitations are explicit; complete verification gates below pass; no dead destination or completed register entry remains |

Tests and documentation change with each slice. Do not postpone E2E expectation updates until
the final phase. No phase links to a placeholder or removes a working legacy pathname.

P1 uses the existing `/live/settings` entry and its working `#account`,
`#workspace-manager` and `#workspace-shares` anchors where needed. Keep Data tools reachable
through that Settings page until its focused view exists. P2 changes these links to the
allowlisted `?section=...` destinations and enables Collection local navigation in the same
slice as the resolver and section bodies. Do not add query links that still render the full
legacy page merely because they return 200.

Job destination links belong to this menu slice; the shared polling, missing-job/auth
transitions and completion refresh contract belong to the separate
[Performance plan](PERFORMANCE-AND-LOADING-PLAN.md). Use one implementation of that behavior.

Rollback is code-only for this presentation change; it does not undo test writes. Revert only
the affected change, preserve unrelated work, and request deployment authorization separately
under AGENTS.md. Mockup smoke validates fixtures only; validate prod behavior independently.
Keep live retired throughout.

## 7. Verification gates

For this document-only revision, verify relative links and source-symbol references. Do not
report runtime/UI behavior as implemented or tested by a documentation edit.

For runtime implementation, run the matching AGENTS.md checks in each slice and all applicable
gates before claiming completion:

1. `python -m unittest discover -s tests` — local adapter only.
2. `python -m py_compile backend/server.py backend/db.py backend/pw_login.py`.
3. `node --test tests/*.test.cjs` — include section resolution, role visibility and feedback contracts.
4. `npx tsc --noEmit -p apps/web/tsconfig.json`; `npm run typecheck`.
5. Biome/Ruff lint and format checks on the changed supported files, following AGENTS.md's
   Windows CRLF guidance.
6. `npm run build:web`; use `npm run build` if build configuration or shared types change.
7. Local variant checks: mockup `/` plus implemented read pages such as `/live`,
   `/live/items` and `/live/sources` return 200 with fixture content, no login and no
   Supabase/API/worker data calls. Asset and RSC navigation requests are expected. Match the
   current `test_mockup_live_serves_fixtures_without_login` contract in
   [E2E variants](../../e2e/test_variants.py); do not restore the obsolete `/live` → `/`
   expectation. Keep retired live `/retired` and `/api/health` checks, prod
   login/member/nonmember gates, public share/account-invite routes and workspace invite
   acceptance. Preserve stable route and encoded prod deep-link expectations.
8. Browser checks at 390/768/1024/1440, both themes and EN/TH: no document overflow, console
   errors or dead links; visible focus, disclosure dismissal/focus return and active state.
9. Test owner, editor, viewer and narrowly permitted custom roles, including collect-only and
   export-only roles. Viewers retain personal settings; unauthorized actions fail server-side.
10. Check every Settings section, legacy bare/hash URL, response flag, one-time generated-link
    consumer, password-reset return, job completion link and workspace switch. Use fixtures/
    mocks for action contracts; use disposable data only for explicitly authorized live smoke.

## 8. Decisions adopted and separate feature candidates

Adopted: stable pathnames; grouped research; Ads top-level; inline saved views; focused
Settings queries with a legacy fallback; separate Account and Workspace; existing badges;
independent mockup. The earlier hard-cutover/alias-removal phase is dropped.

The following are documented candidates or existing limitations, not assigned open work:

- Saved-view manager/rename: storage currently has `{id,name,query}` only. First define a
  canonical restore destination or a versioned optional pathname with legacy compatibility.
  A deleted profile currently resolves to no profile filter and can broaden results; a future
  improvement must show an unavailable-profile state rather than silently widen the scope.
- New-since accuracy: the marker is currently browser/scope-local, not per-account. Future
  correction needs verified account + workspace namespacing, a one-time reset of old markers,
  and a read projection containing row identity, URLs and dates.
- Daily activity/term charts and reliable recent rows: define timestamp semantics, aggregates,
  sample labels and supported read projections first.
- All-kind completed job history, generic cancellation and manual retry: define supported
  worker behavior and gated actions first.
- ID-based profile edit/rename and source-controlled Collect: separate from name-based save;
  collector integration changes require the owner's decision.
- Full backup/restore and import identity/field repair: define a complete round-trip contract
  and verification before adding any backup claim. No schema/API change is implied here.

Stop and resolve scope if implementation requires a dependency, schema/RLS/API/integration
change, an auth bypass, new destructive behavior, or a permission/variant regression. Resolve
mobile overflow or focus regressions before completing the affected slice.

## Source references

- [Settings page](../../apps/web/app/live/(shell)/settings/page.tsx) and
  [Settings actions](../../apps/web/app/live/(shell)/settings/actions.ts).
- [Workspace admin actions](../../apps/web/app/live/(shell)/workspace-admin-actions.ts) and
  [permission catalog](../../apps/web/lib/workspaces/permissions.ts).
- [Item queries](../../apps/web/lib/data/items-query.ts),
  [summary reads](../../apps/web/lib/data/live.ts) and
  [scope resolution](../../apps/web/lib/data/scope.ts).
- [Saved views](../../apps/web/components/live/saved-views.tsx),
  [new-since marker](../../apps/web/components/live/new-since.tsx) and
  [job feedback](../../apps/web/lib/job-feedback.ts).
