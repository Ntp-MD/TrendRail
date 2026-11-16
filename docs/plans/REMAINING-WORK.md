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

- Viewer and custom-role (`items.view` only) still see **data exports (2), import form, prune
  form, profile create form, collect button** and **26 item checkboxes** on `/live/items`.
  These must be hidden/disabled by `exports.run`, `items.manage`, `sources.manage`,
  `collect.run`, and the bulk-selection control by `items.manage`.
- Editor shows **0 item checkboxes** on `/live/items` despite `items.manage`, and 0 export
  links on that page despite `exports.run` — the items toolbar/bulk gating is inconsistent and
  needs the same permission source as the server checks.
- Share section renders 0 cards for a member without `sharing.manage`; add an explicit
  no-permission empty state instead of a blank focused section.
- Roles/members cards are readable for editors/viewers (expected) but their action buttons must
  stay hidden/disabled; re-check after the fixes.

Account setup notes: admin API creation and role walking were approved by the owner; no emails
were sent; membership and custom role were cleaned up. The confirmed test account still exists
without workspace access — delete it on request.

Remaining before the menu sections close:

- Fix the UI gating gaps above, re-run the role matrix (same script path), then run the full
  240-check matrix once more.
- Then close the menu sections in [docs/README.md](../README.md) and delete this register.
