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

- Reconcile remaining copy with the existing contracts (collection copy: profile keywords vs
  `COLLECT_CONNECTORS`; active-items JSON export wording shipped 2026-11-16; prune copy matches
  export rather than backup, permanent prune scope, profile keywords vs `COLLECT_CONNECTORS`)
  and remove prod roadmap copy for features that do not exist.
- Run the full plan §7 gate list: research and item lifecycle checks, browser checks at
  390/768/1024/1440 in both themes and EN/TH, owner/editor/viewer/custom-role coverage, and
  every Settings URL, response flag, generated-link consumer, password-reset return and
  workspace switch.
- Close the menu sections here and in [docs/README.md](../README.md); delete this register when
  nothing else is open.
