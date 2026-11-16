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

Remaining before the menu sections close:

- Role matrix owner/editor/viewer/custom: needs editor/viewer/custom test accounts or explicit
  owner sign-off to skip. Only the owner account exists locally, and creating accounts needs a
  disposable inbox for the invite flow.
- Then close the menu sections in [docs/README.md](../README.md) and delete this register.
