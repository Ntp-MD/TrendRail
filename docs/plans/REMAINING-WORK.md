# Remaining work

Single open-work register ([AGENTS.md](../../AGENTS.md) §3). Add an item when work is assigned;
remove it in the same change that ships or declines it. Do not open a second register.

Last updated: 2026-11-17.

## Menu redesign — verification gates and closure

Source: [MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md) §7. Feature work is shipped (P1 grouped
sidebar/mobile disclosures; P2 stable-URL Shell resolver, focused Settings renders/reads,
Workspace/Share split, section-aware titles, focused links, job-feedback redirects,
workspace-switch section preservation, Collection local navigation and mobile section active
state; P3 copy reconciliation). Remaining before the menu sections close:

- Run the full plan §7 gate list: research and item lifecycle checks; browser checks at
  390/768/1024/1440 in both themes and EN/TH for every route; owner/editor/viewer/custom-role
  coverage; every Settings URL, response flag, generated-link consumer, password-reset return
  and workspace switch.
- Partial evidence already recorded: 84-check sweep (13 routes x 4 widths light-EN; dark-EN
  390/1440; TH 390/1440) with 0 overflow and 0 HTTP errors; `/live` + `/live/ideas` re-gate
  14/14 clean after the key fixes; Collection nav and mobile section active state verified in a
  real browser (sources, settings profiles/jobs, legacy `collect=2`, section-only client nav,
  mobile 390).
- Role coverage needs editor/viewer/custom-role test accounts (owner action if those accounts
  are not available locally); generated invite-link consumers need one disposable-inbox run.
- Close the menu sections in [docs/README.md](../README.md); delete this register when it is
  empty.
### Gate evidence added 2026-11-17
- Generated-link consumers (real browser): `?workspaceInvite=` and `?accountInvite=` resolve the
  Workspace section with the matching `/live/join/<token>` / `/join/<token>` value;
  `?shareLink=` resolves Client share with `/share/<token>`; titles match the section.
- Password-reset return: `/auth/callback?next=/live/settings` (legacy full-page fallback), which
  plan §2 explicitly allows to remain.
- Still open: role matrix (owner/editor/viewer/custom needs test accounts or owner sign-off),
  full EN/TH matrix for every route at 390/768/1024/1440, then docs closure + register deletion.