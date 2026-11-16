# TrendRail docs

Last updated: 2026-11-16. Code is the source of truth. One open plan is tracked:
[UI polish remaining](plans/UI-POLISH-REMAINING-PLAN.md). Open owner/ops actions live in the
root README collector list and the notes.

## Current reference

| Document | Use |
|---|---|
| [AGENTS.md](../AGENTS.md) | Working rules, verification, failure protocol |
| [DB.md](DB.md) | Supabase schema, mapping from `data/*.json`, dedup/upsert |
| [DEPLOY.md](DEPLOY.md) | Vercel, Render, local worker, env vars |
| [PRIVACY.md](PRIVACY.md) | PDPA notice, cookie inventory, owner review checklist |
| [DESIGN.md](DESIGN.md) | Visual language and design system |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Target topology, module split, data model, performance, serving, phased roadmap (proposal) |
| [UI polish remaining](plans/UI-POLISH-REMAINING-PLAN.md) | Open backlog: i18n batch 2 decision, small visual fixes, post-deploy cache/QA steps |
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
English-first UI with EN/TH toggle for shell/login/home.

UI (2026-11-16): deep UX/UI polish sweep shipped on `main` (`df43cea`…`a4cf41a`): brand refresh
(logo/favicons/OG), branded notice pages, unified card/table/form/chart spacing, settings form
system, items filter grid, mobile chart/nav/menu fixes. Verified with 104 Python tests,
`tsc`/`biome`, 36/36 overflow checks and 90+ screenshots; remaining polish and the i18n decision
are in the plan above.

All earlier plans are closed and deleted. The only open plan is the
[UI polish remaining](plans/UI-POLISH-REMAINING-PLAN.md) backlog above. Durable decisions from the
closed plans (UX improvement, user menu/settings, collector integration, workspace multi-tenant,
workspace apply checklist, invite-only auth) are in `DEPLOY.md`, `DB.md`, `AGENTS.md`, the root
README, and the security notes.

### Open owner/ops actions (not plan files)

- Collector: GDELT still returns 429; GNews is the live provider. GDELT retry command,
  GNews feed-term rights, next-source policy, Render `social-tracker-api` suspension,
  Supabase backup/restore drill, monitoring window and local worker restart are listed in the
  root [README](../README.md#collector-framework).
- Auth: Supabase Auth must keep "Allow new users to sign up" ON for invite OTP, with SMTP /
  rate limits and `/auth/callback*` redirect allowlist configured; magic link must be opened in
  the same browser that requested it (PKCE). Set the owner password and verify password/Google
  login before signing out. Run one real disposable-inbox invite E2E.
- Workspace residuals accepted/deferred: share-link rate limiting/passcode, thumbnail storage
  still under legacy `user_id`, optional `?workspace=` URL state, automated two-account E2E.
- UI: remaining research pages are Thai; batch-2 translation is pending.

## Post-cutover

Migration completed 2026-11-11: Vercel prod deployed, legacy redirects 307 → `/live`, GitHub
Pages disabled. Current variants: `mockup` (fixtures), `prod` (data/writes), `live` (retired
notice). Rollback points: git tag `pre-next-migration`, the previous prod deployment, and the
verified logical backups under `data/backups/`. Collector operators are manual-only; no
scheduler. Applied migration order and restore/rollback steps are in `DEPLOY.md`.

## Reference input

| Document | Use |
|---|---|
| [reference/public_data_collector_agent_integration_guide.md](reference/public_data_collector_agent_integration_guide.md) | External collector guide; historical input to the closed collector plan |

## Notes

| Document | Use |
|---|---|
| [notes/SECURITY-AND-PROJECT-HEALTH.md](notes/SECURITY-AND-PROJECT-HEALTH.md) | Security, code quality, operational health, and handoff reminders |
| [notes/STRUCTURE-AUDIT.md](notes/STRUCTURE-AUDIT.md) | Layout audit, dead-code/clutter cleanup, invariants, and open structure findings |

## Layout

```
docs/
  README.md
  ARCHITECTURE.md
  DB.md
  DEPLOY.md
  DESIGN.md
  plans/       (empty — every plan closed 2026-11-15)
  reference/   public_data_collector_agent_integration_guide.md
  notes/       SECURITY-AND-PROJECT-HEALTH.md, STRUCTURE-AUDIT.md
```
