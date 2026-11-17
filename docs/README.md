# TrendRail docs

Last updated: 2026-11-17. Code is the source of truth. No open work register: the [menu redesign
plan](plans/MENU-REDESIGN-PLAN.md) is shipped and gated (P1 grouped sidebar/mobile bar; P2
stable-URL Shell, focused Settings, Collection local navigation, mobile section state; P3 copy
and browser gates). Open owner/ops actions live in the root README collector list. The separate
[performance/loading plan](plans/PERFORMANCE-AND-LOADING-PLAN.md) defines baseline measurement,
lighter queries, request reuse, soft navigation, shared polling and streaming; implementation has
not started.

## Current reference

| Document | Use |
|---|---|
| [AGENTS.md](../AGENTS.md) | Working rules, verification, failure protocol |
| [plans/MENU-REDESIGN-PLAN.md](plans/MENU-REDESIGN-PLAN.md) | Stable-URL navigation and focused Settings design; P1–P3 shipped and gated |
| [plans/PERFORMANCE-AND-LOADING-PLAN.md](plans/PERFORMANCE-AND-LOADING-PLAN.md) | Detailed performance/loading phases, measurement, file scope and verification; implementation not started |
| [plans/UX-UI-DIRECTION.md](plans/UX-UI-DIRECTION.md) | UX/UI direction applying the installed ai-design-skills to this app; guidance, not assigned work |
| [DB.md](DB.md) | Supabase schema, mapping from `data/*.json`, dedup/upsert |
| [DEPLOY.md](DEPLOY.md) | Vercel, Render, local worker, env vars |
| [PRIVACY.md](PRIVACY.md) | PDPA notice, cookie inventory, owner review checklist |
| [DESIGN.md](DESIGN.md) | Visual language and design system |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Target topology, module split, data model, performance, serving, phased roadmap (proposal) |
| [Favicon (120×120 PNG)](brand/trendrail-favicon-120.png) | Square train-and-rail mark for Next.js and legacy pages, derived from the logo mark |
| [Favicon square master](brand/trendrail-favicon-square.png) | 1254×1254 source artwork derived from the logo mark; `apps/web/app/icon.svg` adds a dark-mode variant |
| [Logo master](brand/trendrail-master.png) | 2172×724 light-background logo; source for `apps/web/public/assets/trendrail-logo.png` and `legacy/assets/trendrail-logo.png` |
| [Dark-surface logo](brand/trendrail-for-darkmode.png) | 2172×724 white/green logo for dark panels, the OG share card, and `trendrail-logo-dark.png` in the web and legacy apps |
| [Favicon source](brand/fav.png) | Earlier favicon export kept for reference |
| [Earlier symbol explorations](brand/trendrail-highspeed-logo-concepts.html) | Superseded concept study |
| [Earlier full logo board](brand/trendrail-full-logo-concepts-16x10.png) | Ten options; the logo master above is selected |
| [Earlier train logo board](brand/trendrail-train-logo-concepts.png) | Concept board kept for reference |
| [Unselected vector studies](brand/trendrail-logo-train-t.svg) and [logo trace](brand/trendrail-logo.svg) | Drafts kept for reference; not used by the app |

## Current state

Production (2026-11-15): workspace multi-tenant schema + RLS applied and deployed
(`WORKSPACES_ENABLED=1`); invite-only auth (owner password/Google login, owner-generated
single-use account invites, Supabase OTP verification, personal empty workspace); prod
`/share/[token]` client links; `trendrail-live` retired (`LIVE_RETIRED=1` → `/retired`);
English-first UI with EN/TH toggle for the app shell and research pages.

UI (2026-11-16): deep UX/UI polish sweep shipped on `main` (`df43cea`…`a4cf41a`): brand refresh
(logo/favicons/OG), branded notice pages, unified card/table/form/chart spacing, settings form
system, items filter grid, mobile chart/nav/menu fixes. Verified with 111 Python tests,
`tsc`/`biome`, 36/36 overflow checks and 90+ screenshots.

UI batch 2 (2026-11-16): English-first i18n finished across the research pages, workspace admin,
job feedback and charts; settings/profile/ads/date copy no longer mixes languages; KPI and
invitation-card rhythm aligned. Verified with an authenticated session: prod read pages and one
write (profile create + delete) on prod, settings/items/sources at 1024/768 light+dark with zero
horizontal overflow, 104 tests, `tsc` 0, `biome` 0 on the changed files.

UI polish pass (2026-11-16, headless audit of 16 routes x 4 widths x 2 themes): data tables use
fixed columns and clamped titles (long ad-copy titles no longer push Reach/Signal/Link/actions out
of the card); All-items filters are a two-row grid; table-head source tabs wrap; the trash page
has Restore/Delete-forever per row and a pager; settings invite note and share checkbox fixed;
dark-mode link/tab/chip/source-icon contrast corrected; mock mobile table, invite notice and
retired icon cleaned up. Final sweep: 0 horizontal overflow, 0 console errors, 0 broken images,
0 missing alt at 1440/1024/768/390 in both themes.

Navigation (2026-11-17): menu P1 shipped — Research/Library sidebar groups, Collection entry,
Trash discovery, prod roadmap teasers removed, and a four-entry mobile bar (Overview, Research,
Collection, More) with keyboard, Escape and focus-return disclosures. Verified at 1440 and 390
in light/dark and EN/TH against an isolated mockup build (no overflow, no console errors, no
Supabase/API calls); web `tsc` and biome clean.

Navigation (2026-11-17, P2–P3): stable `?section=` Settings URLs with the legacy full-page
fallback, focused section reads, Workspace/Share split, section-aware titles, focused
menu/workspace/job links, workspace-switch section preservation, Collection local navigation
(Sources / Settings Profiles / Settings Jobs with `aria-current`) and mobile section active
state. Copy reconciled (active-items export/import, prune scope, `COLLECT_CONNECTORS`). Verified
in the full EN/TH matrix (15 routes × 390/768/1024/1440 × light/dark = 240 checks, 0 overflow,
0 HTTP, 0 console) plus generated-link, password-reset and Collection browser checks. Role
matrix verified 2026-11-17 on a production build: editor keeps exports/import/prune/profile
create/collect while viewer and custom roles see no mutation controls; the share section shows
its no-permission note. The menu redesign is closed.

All earlier plans are closed and deleted, including the UI polish backlog (2026-11-16). Durable
decisions from the closed plans (UX improvement, user menu/settings, collector integration,
workspace multi-tenant, workspace apply checklist, invite-only auth) are in `DEPLOY.md`, `DB.md`,
`AGENTS.md`, the root README, and the security notes.

### Open owner/ops actions (not plan files)

- Collector: GDELT still returns 429; GNews is the live provider. GDELT retry command,
  GNews feed-term rights, next-source policy, Supabase backup/restore drill, monitoring
  window and local worker restart are listed in the
  root [README](../README.md#collector-framework). (Render `social-tracker-api` is retired —
  removed from the workspace and `Dockerfile`/`render.yaml` deleted 2026-11-16.)
- Auth: Supabase Auth must keep "Allow new users to sign up" ON for invite OTP, with SMTP /
  rate limits and `/auth/callback*` redirect allowlist configured; magic link must be opened in
  the same browser that requested it (PKCE). Set the owner password and verify password/Google
  login before signing out. Run one real disposable-inbox invite E2E.
  Audited 2026-11-16: signups ON, `site_url` = prod origin, and the redirect allowlist now holds
  the wildcard form `…/auth/callback**` for prod and localhost. Still missing: custom SMTP (the
  default mailer allows 2 emails/hour), the owner password, and one real invite E2E.
- Workspace residuals accepted/deferred: share-link rate limiting/passcode, thumbnail storage
  still under legacy `user_id`, optional `?workspace=` URL state, automated two-account E2E.
- Data hygiene: done 2026-11-16. Backup taken, the 5 legacy `Nvidia`/`nvidia` pairs merged with
  `scripts/dedupe_items.py --apply`, and `20261116000000_items_keyword_key_unique.sql` applied
  (unique index on `workspace_id, keyword_key, canonical_url`); collector, Python mirror and
  manual-add upserts now use `keyword_key`. Trash purge, old-item prune and job retention remain
  manual Settings actions — no scheduler.
- UI: batch 2 shipped (English-first, verified 2026-11-16). Optional leftovers: re-scrape the OG
  preview in the Facebook/LinkedIn/X debuggers (URLs are content-hashed, so caches refresh on the
  next crawl anyway) and a `/privacy`, `/share`, `/join` translation pass if Thai copy should
  ever become optional.

## Post-cutover

Migration completed 2026-11-11: Vercel prod deployed, legacy redirects 307 → `/live`, GitHub
Pages disabled. Current variants: `mockup` (fixtures), `prod` (data/writes), `live` (retired
notice). Rollback points: git tag `pre-next-migration`, the previous prod deployment, and the
verified logical backups under `data/backups/`. Collector operators are manual-only; no
scheduler. Applied migration order and restore/rollback steps are in `DEPLOY.md`.

## Layout

```
docs/
  README.md
  plans/
    MENU-REDESIGN-PLAN.md             (design reference; P1–P3 shipped, closed)
    PERFORMANCE-AND-LOADING-PLAN.md   (detailed plan; implementation not started)
    UX-UI-DIRECTION.md                (ai-design-skills direction; guidance)
  ARCHITECTURE.md
  DB.md
  DEPLOY.md
  DESIGN.md
```
