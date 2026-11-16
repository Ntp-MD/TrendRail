# Remaining work

Single open-work register ([AGENTS.md](../../AGENTS.md) §3). Add an item when work is assigned;
remove it in the same change that ships or declines it. Do not open a second register.

Last updated: 2026-11-17.

## Menu redesign — role gate and closure

Source: [MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md) §7. Feature work is shipped: P1 grouped
sidebar/mobile disclosures; P2 stable-URL Shell resolver, focused Settings renders/reads,
Workspace/Share split, section-aware titles, focused links, job-feedback redirects,
workspace-switch section preservation, Collection local navigation and mobile section active
state; P3 copy reconciliation.

Verified gates (2026-11-17):

- Full EN/TH browser matrix: 15 routes x 390/768/1024/1440 x light/dark x EN/TH = **240 checks,
  0 horizontal overflow, 0 HTTP errors, 0 console errors**.
- Resolver and focused Settings: CDP matrix of 10 URLs (fallback, six sections, unknown value,
  legacy `passwordSet`/`collect` flags) with correct cards and titles; node fixture tests 8/8.
- Workspace/Share split reads only their own data; Share renders one card, Workspace four.
- Collection local navigation (`/live/sources`, `section=profiles`, `section=jobs`) with
  `aria-current`, legacy `collect=2` recognition, section-only client navigation, and the mobile
  390 active-state matrix.
- Workspace switch keeps a valid Settings section and drops flags/tokens/fragments (browser
  before/after).
- Generated-link consumers: `workspaceInvite`/`accountInvite` resolve Workspace with the
  `/live/join/<token>` / `/join/<token>` value; `shareLink` resolves Client share with
  `/share/<token>`.
- Password-reset return `/auth/callback?next=/live/settings` (legacy fallback, allowed by §2).
- `tsc` 0, `biome` 0 on touched files.

### Role gate executed 2026-11-17 — UI gating gaps found (fix before closure)

Test account `disdangatm77@gmail.com` was created confirmed via the Supabase admin API (no email
sent), walked through editor/viewer/custom memberships in the owner workspace, then its
memberships and the custom role were removed (account remains, no membership). Browser result:
`shots/audit/role-matrix-result.json`.

Correct: editor sees data exports (2), import/prune, profiles create, collect, and no member
invites or share creation; account sections keep password; workspace section shows 3 cards.

Gaps to fix:

- ~~Items page gating~~ shipped 2026-11-17: new `lib/workspaces/capabilities.ts` drives add item,
  refresh, row actions, bulk selection/bar, exports and the analysis panel from
  `items.manage`/`exports.run`; editor/viewer re-check still pending.
- Items-page gating result: viewer/custom now show 0 export links and 0 bulk checkboxes (fixed);
  editor still shows 0 checkboxes and 0 export links despite `items.manage`/`exports.run` — likely
  capability resolution for non-owner memberships, needs DOM/log diagnosis next round.
- Still open: settings section gating (data exports/import/prune by `exports.run`/`items.manage`,
  profile create/delete by `sources.manage`, collect by `collect.run`), the share
  no-permission empty state, and a final check that roles/members action buttons stay hidden.
  A first attempt to wrap those blocks was reverted to keep the tree green; do it with the
  capabilities helper and verify via the role-matrix script.

Account setup notes: admin API creation and role walking were approved by the owner; no emails
were sent; membership and custom role were cleaned up. The confirmed test account still exists
without workspace access — delete it on request.

Remaining before the menu sections close:

- Fix the UI gating gaps above, re-run the role matrix (same script path), then run the full
  240-check matrix once more.
- Then close the menu sections in [docs/README.md](../README.md) and delete this register.
### Test account note
`disdangatm77@gmail.com` was created confirmed via the Supabase admin API with the owner's
approval and currently has **no workspace membership** (memberships/custom role cleaned up after
each run). Delete the account on request.