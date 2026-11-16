# Remaining work

Single open-work register ([AGENTS.md](../../AGENTS.md) §3). Add an item when work is assigned;
remove it in the same change that ships or declines it. Do not open a second register.

Last updated: 2026-11-17.

## Menu redesign — P2 (focused Settings extraction)

Source: [MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md) §2, §3.4, §4, §6. P1 shipped
2026-11-17 (grouped sidebar, Trash discovery, no prod teasers, mobile Research/More
disclosures). **P2 in progress:** the allowlisted resolver, focused Settings rendering with
section-scoped reads (Account loads no summary/jobs/workspace data), legacy-flag resolution,
section-aware page titles, the Workspace/Share split (Share reads only share links) and focused
menu/workspace/job-feedback links and workspace-switch section preservation shipped; still open:
Collection local navigation and mobile active state for section-only changes.

- Add the allowlisted `?section=` resolver (`account | workspace | share | data | profiles |
  jobs`): resolve a valid explicit section first, then infer from the legacy response flags,
  and keep the existing full-page fallback plus its hash targets.
- Extract the focused Settings bodies. Each section reads only its own data, keeps the existing
  gated actions and permissions, and Account loads no summary, jobs, members, share links or
  invitations.
- Enable Collection local navigation across Profiles/Sources/Jobs with real links and
  `aria-current`; point the Collection entry at Profiles for `sources.manage`/`collect.run`
  users and at Sources otherwise.
- Move menu, workspace and job-feedback links to the focused destinations while keeping legacy
  anchors and generated tokens working through response-flag resolution.
- Update PageTitle and the mobile active state for section-only changes; workspace switching
  keeps a valid section and clears profile/keyword filters, tokens and response flags.

Exit: every new section has its complete reads, actions and feedback; legacy bare and hash URLs
still render; plan §7 gates 1–6 and 9–10 pass.

## Menu redesign — P3 (regression and copy)

Source: [MENU-REDESIGN-PLAN.md](MENU-REDESIGN-PLAN.md) §3.5, §6, §7.

- Copy reconciliation shipped 2026-11-16 (active-items export/import labels, permanent prune
  scope, collector/profile keywords vs `COLLECT_CONNECTORS`); keep only if a later copy edit
  regresses.
- Run the full plan §7 gate list: research and item lifecycle checks, browser checks at
  390/768/1024/1440 in both themes and EN/TH, owner/editor/viewer/custom-role coverage, and
  every Settings URL, response flag, generated-link consumer, password-reset return and
  workspace switch.
- Close the menu sections here and in [docs/README.md](../README.md); delete this register when
  nothing else is open.
### Progress evidence (2026-11-16)
- `?section=` resolver + focused Settings renders/reads, Workspace/Share split, section-aware
  titles, focused menu/workspace/job links and workspace-switch section preservation shipped
  (`4d14095`, `9d42d9d`, `22a6c14`, `4a10511`, `39c235c`).
- Browser gate sweep: 84 checks (13 routes x 4 widths x light-EN; dark-EN at 390/1440; TH at
  390/1440 for 3 routes) -> 0 overflow, 0 HTTP errors; the only console findings were duplicate
  list keys on `/live` + `/live/ideas`, now fixed (item rows, ideas, new-since keys carry an
  index); `/live` re-check 8/8 widths clean.
- Still to gate before closure: full EN/TH matrix (all routes x 390/768/1024/1440), role coverage
  (owner/editor/viewer/custom), every Settings URL/response-flag/generated-link consumer, and the
  Collection + mobile active-state checks after the owner WIP lands.- Re-gate after the key fixes: `/live` + `/live/ideas` 14/14 checks clean (390/768/1024/1440
  light-EN, dark-EN 390/1440, TH 390/1440). Blocker for the last P2 items remains owner WIP in
  `sidebar.tsx` / `mobile-nav.tsx` (uncommitted; 255+/162- lines) plus `.tmp-*` artifacts.