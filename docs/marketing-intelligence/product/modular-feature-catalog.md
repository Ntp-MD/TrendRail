# Modular Feature Catalog

**Scope:** Customer-visible and commercially relevant capabilities in the audited working tree. Internal plumbing is described in `product/functional-scope.md` and the architecture diagrams, not counted as a customer feature unless it creates distinct user value.

**Status legend:** WORKING (implemented and exercised by tests/runtime), PARTIAL (implemented with material conditions), DISABLED (present but off in prod), PLANNED (registry only), MANUAL (human workflow, no automation), UNVERIFIED (code exists, no runtime evidence).

**Evidence:** File paths are web-app-relative unless prefixed with `backend/` or `docs/`; the Next app root is `apps/web/`. Runtime evidence is from the audit date unless stated. Screens were observed on the mockup at `http://127.0.0.1:3000` and the production login at `https://trendrail.vercel.app`.

## M1 — Access and account

### F-01 — Email/password sign-in
- Status: WORKING
- What it does: Supabase SSR auth with email/password, session refresh, stale-session cookie cleanup, and redirect to `/login` for reads.
- Problem: Only invited team members should reach workspace data.
- Inputs → outputs: Email/password → authenticated session or error banner.
- Depends on: Supabase Auth, `apps/web/lib/supabase/ssr.ts`, `proxy.ts`.
- Constraints: Invite-only access; no public signup; no SSO.
- Roles: All users.
- Evidence: `apps/web/app/login/page.tsx`, `proxy.ts`, `lib/auth/*`, `tests/node/web_auth.test.cjs`.

### F-02 — Google sign-in
- Status: PARTIAL / disabled in the UI
- What it does: A Google OAuth action exists, but the live login screen says "Google sign-in is unavailable. Use your password."
- Problem: Faster login for Google Workspace users.
- Inputs → outputs: Google account → session (when configured).
- Depends on: Supabase OAuth provider, callback route.
- Constraints: Disabled or unconfigured in the observed deployment; do not market it until enabled.
- Roles: All users.
- Evidence: `apps/web/app/login/page.tsx`, `app/auth/callback/route.ts`.

### F-03 — Invite-only app access
- Status: WORKING
- What it does: Owner bypass or active workspace membership gates the app; account invites and invite completion are separate flows.
- Problem: Prevent open registration and keep the beta controlled.
- Inputs → outputs: Verified user identity → allow or 401/403/503/redirect.
- Depends on: `lib/auth/app-access.ts`, `lib/auth/workspace-access.ts`, `proxy.ts`.
- Constraints: Fail closed; `/api/health` and `/api/share*` exempt; `/live/join/*` exempt.
- Roles: Owner, invited members.
- Evidence: `proxy.ts`, `lib/auth/app-access.ts`, `lib/workspaces/invites.ts`, migrations `20261115000200_invite_auth.sql`.

### F-04 — Password reset
- Status: WORKING
- What it does: Sends a Supabase reset link and handles the reset form.
- Problem: Users need self-service recovery without support.
- Inputs → outputs: Email → reset email; token + new password → updated password.
- Depends on: Supabase Auth, `/login` reset disclosure.
- Constraints: Email deliverability depends on Supabase settings.
- Roles: All users.
- Evidence: `apps/web/app/login/page.tsx`.

### F-05 — Thai/English interface
- Status: WORKING
- What it does: Thai source copy with an English dictionary and a language toggle; server reads the language cookie.
- Problem: Thai teams work in Thai; mixed teams need English.
- Inputs → outputs: Language toggle/cookie → TH or EN UI.
- Depends on: `lib/i18n.ts`, `components/i18n/*`, `lib/i18n-server.ts`.
- Constraints: Translation coverage is broad but not guaranteed on every string; RTL not supported.
- Roles: All users.
- Evidence: `lib/i18n.ts`, `components/i18n/language-toggle.tsx`, tests.

### F-06 — Light/dark theme
- Status: WORKING
- What it does: Theme toggle with a pre-paint boot script to avoid a light flash.
- Problem: Long research sessions in different lighting.
- Inputs → outputs: Toggle → `data-theme` and persisted preference.
- Depends on: `lib/theme.ts`, CSS tokens, `components/live/theme-toggle.tsx`.
- Constraints: Theme is client-side; system preference is the default.
- Roles: All users.
- Evidence: `app/layout.tsx`, `lib/theme.ts`, `public/assets/css/variables.css`.

## M2 — Workspaces and access control

### F-07 — Workspaces
- Status: WORKING
- What it does: Isolated containers for items, sources, analyses, jobs, AI outputs, and settings. Limits: 3 owned, 2 shared.
- Problem: A user may run one brand and serve client brands without mixing data.
- Inputs → outputs: Create/select workspace → scoped reads and writes.
- Depends on: `workspaces` tables, `workspace_members`, RLS, `lib/workspaces/*`.
- Constraints: Workspaces are mandatory; `WORKSPACES_ENABLED=0` is unsupported.
- Roles: Owner, members.
- Evidence: `docs/db.md`, migrations `20261115000000_workspaces.sql`, `lib/workspaces/limits.ts`.

### F-08 — Workspace switcher
- Status: WORKING
- What it does: Switches the active workspace cookie and reloads scoped data.
- Problem: Agencies and multi-brand owners need a fast context switch.
- Inputs → outputs: Selected workspace → new active scope.
- Depends on: `components/live/workspace-switcher.tsx`, `lib/workspaces/selection.ts`.
- Constraints: Shared-slot cap applies.
- Roles: Members with more than one workspace.
- Evidence: `app/live/(shell)/layout.tsx`, `components/live/workspace-switcher.tsx`.

### F-09 — Roles and permissions
- Status: WORKING
- What it does: Owner, admin, editor, viewer, and custom roles; 7 delegable permissions and 4 owner-only permissions.
- Problem: A team needs to let a creator manage items without letting them delete the workspace.
- Inputs → outputs: Role assignment → allowed actions; server actions re-check.
- Depends on: `lib/workspaces/permissions.ts`, `rules.ts`, RLS helpers.
- Constraints: One owner; owner-only settings/delete/transfer/roles.
- Roles: Owner, admin, editor, viewer.
- Evidence: `lib/workspaces/permissions.ts`, `lib/workspaces/rules.ts`, `docs/db.md`.

### F-10 — Workspace invites
- Status: WORKING
- What it does: Hashed-token invites with optional email lock, role, expiry, used/revoked state.
- Problem: Add a teammate without sharing a password.
- Inputs → outputs: Email/role → invite link; accept → membership.
- Depends on: `workspace_invites`, `lib/workspaces/invites.ts`, join pages.
- Constraints: Owner-only; link is single-use and expiring.
- Roles: Owner.
- Evidence: `apps/web/app/join/[token]/page.tsx`, `lib/workspaces/invites.ts`, migration.

### F-11 — Workspace share links
- Status: WORKING
- What it does: Read-only client link with keyword scope, 3/7/15/30-day expiry, optional downloads, view count, and revocation.
- Problem: Show a client the evidence without giving dashboard access.
- Inputs → outputs: Scope + expiry → token URL; view → read-only summary and optional export.
- Depends on: `workspace_shares`, service-role share routes, `summary.css`.
- Constraints: No login; only scoped read-only content; token must stay secret.
- Roles: Owner or `sharing.manage`.
- Evidence: `app/share/[token]/page.tsx`, `lib/workspaces/shares.ts`, `docs/db.md`.

### F-12 — Workspace lifecycle
- Status: WORKING
- What it does: Rename, archive, delete with cascade, owner transfer rules, and slot release.
- Problem: Keep the workspace list current and stay inside the caps.
- Inputs → outputs: Settings action → updated workspace.
- Depends on: Settings server actions, SQL guards.
- Constraints: Owner-only; irreversible delete; transfer guarded.
- Roles: Owner.
- Evidence: `app/live/(shell)/settings/page.tsx`, `app/live/(shell)/settings/actions.ts`, migration `20261123000000_workspace_delete_cascade.sql`.

## M3 — Sources and integrations

### F-13 — Source registry and picker
- Status: WORKING
- What it does: Presents fetch sources with run mode, setup requirement, and availability; separates social/news/ads/data groups.
- Problem: Not every source is equal; users need to know what will run and what needs setup.
- Inputs → outputs: Registry + connection state → picker options.
- Depends on: `lib/data/sources.ts`, `source_connections`, `integration_settings`.
- Constraints: Only inline/playwright sources are selectable; planned/manual are informational.
- Roles: Members with `collect.run`/`sources.manage`.
- Evidence: `lib/data/sources.ts`, `app/live/(shell)/sources/page.tsx`.

### F-14 — Source health and connections
- Status: WORKING
- What it does: Shows connected/needs-setup/disconnected state, tested status, last run, and source metadata.
- Problem: A failed source should not look like "no results".
- Inputs → outputs: Connection + test results → status badges and messages.
- Depends on: `source_connections`, `source_status`, test-connection actions.
- Constraints: Playwright sources depend on the local worker/session.
- Roles: Members with source access.
- Evidence: `components/live/sources-health-test.tsx`, `lib/integrations/test-connection.ts`.

### F-15 — Integration setup and BYOK
- Status: WORKING
- What it does: Stores encrypted provider keys (key hint only to the browser) and browser-login setup requests for session-based sources.
- Problem: Some sources require the customer's own key or a one-time login.
- Inputs → outputs: Key or login request → enabled connection.
- Depends on: `integration_settings`, `integration_setup_requests`, worker polling.
- Constraints: Service-role only; no key ever reaches the client; session login needs a local browser.
- Roles: Owner/admin with `sources.manage`.
- Evidence: `lib/integrations/settings.ts`, migration `20261119010000_integration_setup.sql`, Settings UI.

### F-16 — Source availability limits
- Status: WORKING / documented
- What it does: Names planned, manual, removed, and blocked sources (Bluesky, Mastodon, GDELT 429, Meta Ad Library manual, TikTok Creative Center manual).
- Problem: Avoid promising coverage the product does not have.
- Inputs → outputs: Roadmap status → source card copy.
- Depends on: `SOURCE_ROADMAP`.
- Constraints: A planned source is not a feature.
- Roles: All viewers.
- Evidence: `lib/data/sources.ts`, `app/live/(shell)/sources/page.tsx`.

## M4 — Collection and jobs

### F-17 — Search Now
- Status: WORKING
- What it does: Starts a manual collection from a keyword or saved profile, with source selection, freshness window, and result limits.
- Problem: The core job: "find what is being said about X now".
- Inputs → outputs: Keyword/profile + sources + days → job and collected items.
- Depends on: `lib/collect/run-fetch.ts`, jobs, source adapters.
- Constraints: Manual only; max keyword 120 chars (collector job), bounded results per source.
- Roles: `collect.run`.
- Evidence: `app/live/(shell)/page.tsx`, `components/live/fetch-strip.tsx`, `lib/collect/run-fetch.ts`.

### F-18 — Job queue and progress
- Status: WORKING
- What it does: Creates a queued job, claims it with a lease, reports progress/total, supports cancel and retry, and updates a polling overlay/toast.
- Problem: Collection is not instant; users need confidence it is running and a way to stop it.
- Inputs → outputs: Job request → queued/running/done/error/cancelled with progress.
- Depends on: `jobs`, `worker_status`, `/api/jobs/*`, workers.
- Constraints: Inline sources run on Vercel; Playwright sources are re-queued for the worker; no scheduler creates jobs.
- Roles: `collect.run`.
- Evidence: `lib/collect/run-fetch.ts`, `lib/data/jobs.ts`, `components/live/job-indicator.tsx`, `docs/db.md`.

### F-19 — YouTube search
- Status: WORKING
- What it does: Scrapes YouTube results (native, no Agent Reach), extracts video renderers, filters by age, returns up to 12 items with views.
- Problem: Video demand and competitor content are a core signal.
- Inputs → outputs: Keyword + max age → video items with views, channel, published.
- Depends on: `lib/collect/sources.ts:136`, YouTube HTML/initial data.
- Constraints: Scraping can break when markup changes; Thai region/language; no quota key.
- Roles: `collect.run`.
- Evidence: `lib/collect/sources.ts`, `tests/node/inline_fetch.test.cjs`.

### F-20 — Google News RSS
- Status: WORKING
- What it does: Queries Google News RSS with a Thai locale and recency operator, returns up to 10 items with source and publication date.
- Problem: News context is fast and credible for many categories.
- Inputs → outputs: Keyword + max age → news items.
- Depends on: `lib/collect/sources.ts:213`, Google News RSS.
- Constraints: RSS shape can change; snippets may be duplicated; no paywall handling.
- Roles: `collect.run`.
- Evidence: `lib/collect/sources.ts`, tests.

### F-21 — Web search (Agent Reach / Exa)
- Status: WORKING (conditional on the signed function/key)
- What it does: Calls a private signed Python function for web results, validates URLs, normalizes fields, and stores items.
- Problem: Social and news leave gaps; the open web fills them.
- Inputs → outputs: Keyword → web items with URL, title, snippet, published.
- Depends on: `apps/web/api/reach_youtube.py`, `SUPABASE_SERVICE_ROLE_KEY` for signing, `REACH_YOUTUBE_LOCAL_URL` locally.
- Constraints: Depends on an external service; no key in the browser; errors are surfaced.
- Roles: `collect.run`.
- Evidence: `lib/collect/agent-reach.ts`, `apps/web/api/reach_youtube.py`, `tests/python/test_cloud_reach.py`.

### F-22 — Google Trends Thailand
- Status: WORKING
- What it does: Reads the official Thailand trending RSS, filters by keyword (or `*`), and builds explore links. It does not provide arbitrary keyword interest-over-time.
- Problem: Category demand and emerging topics.
- Inputs → outputs: Keyword → trending items with approximate traffic and date.
- Depends on: `https://trends.google.com/trending/rss?geo=TH`.
- Constraints: Daily trending only; keyword filter is substring; no historical series.
- Roles: `collect.run`.
- Evidence: `lib/collect/sources.ts:316`, migration `20261124090000_thai_signal_sources.sql`.

### F-23 — Wikipedia Thailand pageviews
- Status: WORKING
- What it does: Reads the Wikimedia top pageviews API for Thai Wikipedia (2-day lag), filters and ranks items.
- Problem: Public attention signal without platform API access.
- Inputs → outputs: Keyword → articles with rank and views.
- Depends on: Wikimedia REST API.
- Constraints: Top pages only; 1-2 day lag; Thai Wikipedia volume is lower than social.
- Roles: `collect.run`.
- Evidence: `lib/collect/sources.ts:367`, migration.

### F-24 — TikTok search
- Status: PARTIAL / worker-dependent
- What it does: Playwright collector on the local worker, with a saved TikTok session.
- Problem: Short-video trends are central in Thailand.
- Inputs → outputs: Keyword → TikTok items with plays/likes where available.
- Depends on: Local worker, `sessions/`, `backend/services/sources.py`.
- Constraints: No browser on Vercel; session expiry; anti-bot; no guarantee of results.
- Roles: `collect.run` with worker available.
- Evidence: `lib/data/sources.ts` (tiktok, playwright), `backend/services/sources.py`, `docs/architecture.md`.

### F-25 — Facebook Ads Library
- Status: PARTIAL / worker-dependent
- What it does: Playwright collector for the Facebook Ad Library with a saved session; the UI labels it "FB Ads".
- Problem: See competitor creative and offers.
- Inputs → outputs: Keyword → ad items with Library IDs and snapshots.
- Depends on: Local worker, Facebook session, ad library markup.
- Constraints: Anonymous access returned 403 in a live check (2026-11-27); Meta's official API does not cover general commercial ads outside the EU/UK; ToS risk.
- Roles: `collect.run` with worker/session.
- Evidence: `lib/data/sources.ts`, `lib/integrations/source-help.ts`, live check.

### F-26 — TikTok Ads / Creative Center
- Status: PARTIAL / worker-dependent
- What it does: Playwright collector for TikTok Creative Center top ads.
- Problem: Short-video ad inspiration and competitor angles.
- Inputs → outputs: Keyword → ad items with creative and metadata.
- Depends on: Local worker, Creative Center markup/session.
- Constraints: No official public API; an unauthenticated internal API call returned "no permission" (2026-11-27); ToS risk.
- Roles: `collect.run` with worker.
- Evidence: `lib/data/sources.ts`, live check.

### F-27 — GDELT and collector framework
- Status: BLOCKED / disabled
- What it does: Collector framework with GDELT and GNews options; GDELT is blocked by provider 429 and GNews is also available through the collector.
- Problem: Open news coverage beyond Google.
- Inputs → outputs: Collector job → dry-run evidence or records when writes enabled.
- Depends on: `backend/collectors/*`, `COLLECTOR_WRITE_ENABLED=1`.
- Constraints: Dry-run by default; no scheduler; not a customer-facing Search Now source.
- Roles: Owner/operator.
- Evidence: `docs/architecture.md`, `lib/data/sources.ts`, `backend/collectors/registry.py`.

## M5 — Items and signals

### F-28 — Overview dashboard
- Status: WORKING
- What it does: Shows the new-since-last-visit card, KPIs, charts, source mix, latest items, and the Search Now entry.
- Problem: A user needs orientation before diving into rows.
- Inputs → outputs: Workspace items + counts → summary cards and charts.
- Depends on: `app/live/(shell)/page.tsx`, `components/live/overview-brief.tsx`, `charts.tsx`, `new-since.tsx`.
- Constraints: Mockup uses fixtures; production needs data.
- Roles: `items.view`.
- Evidence: `app/live/(shell)/page.tsx`, mockup screenshots, `npm run audit:mockup`.

### F-29 — All Items table
- Status: WORKING
- What it does: Filterable, sortable, paginated table with keyword/search/source/sort/direction, quick date ranges, row details, bulk select, and per-page controls.
- Problem: The evidence needs triage, not a feed.
- Inputs → outputs: Filters/sort/page → rows; selection → bulk actions.
- Depends on: `app/live/(shell)/items/page.tsx`, `components/live/item-rows.tsx`, `lib/data/items-query.ts`.
- Constraints: Large datasets need pagination; destructive actions need confirmation.
- Roles: `items.view`; manage actions need `items.manage`.
- Evidence: `app/live/(shell)/items/page.tsx`, tests.

### F-30 — Item detail and edit
- Status: WORKING
- What it does: Opens a row's details and supports editing title/body/URL/keyword/source-ish fields, with validation and redirect.
- Problem: Collected data is messy; a human needs to correct or annotate it.
- Inputs → outputs: Edited fields → updated item; errors → form feedback.
- Depends on: `items/[id]/edit/page.tsx`, server actions.
- Constraints: Workspace-scoped; trashed items are not editable; audit of edits is limited.
- Roles: `items.manage`.
- Evidence: `app/live/(shell)/items/[id]/edit/page.tsx`.

### F-31 — Archive, trash, restore
- Status: WORKING
- What it does: Soft archive, soft delete with 7-day retention, restore, permanent purge, and cleanup.
- Problem: Keep the working set clean without losing evidence accidentally.
- Inputs → outputs: Archive/delete action → state change; restore/purge → reversal or deletion.
- Depends on: `archived_at`, `deleted_at`, cleanup action.
- Constraints: Trashed rows hold the unique slot; 7-day retention is code behavior; purge is irreversible.
- Roles: `items.manage`.
- Evidence: `lib/data/items-query.ts`, `app/live/(shell)/trash/page.tsx`, `docs/db.md`.

### F-32 — New-since / mark as read
- Status: WORKING
- What it does: Per-row NEW badges and a count line, backed by localStorage per scope; "mark as read" clears both the count and the badges.
- Problem: A repeat visitor needs to see what changed since the last visit.
- Inputs → outputs: Scope key + localStorage timestamp → NEW badges/count.
- Depends on: `components/live/items-freshness.tsx`, `new-since.tsx`.
- Constraints: Per-browser, not per-user; clearing the browser resets the state; no server-side read receipts.
- Roles: `items.view`.
- Evidence: `components/live/items-freshness.tsx`, `items-freshness.test.cjs`.

### F-33 — Terms and tracked keywords
- Status: WORKING
- What it does: Ranks terms mentioned in the current scope and lists tracked keywords with counts/links.
- Problem: A user needs the vocabulary of the category, not just rows.
- Inputs → outputs: Items → ranked terms; keyword → filtered view.
- Depends on: `keyword_stats`, `app/live/(shell)/terms/page.tsx`.
- Constraints: Term extraction quality varies by language/source; no sentiment.
- Roles: `items.view`.
- Evidence: `app/live/(shell)/terms/page.tsx`, `lib/data/*`.

### F-34 — Ads view
- Status: WORKING (display) / PARTIAL (supply)
- What it does: Lists collected FB Ads and TikTok Ads items, with counts and source grouping.
- Problem: Ad creative is a separate research job from organic content.
- Inputs → outputs: Collected ad items → ads page.
- Depends on the Playwright collectors (F-25/F-26).
- Constraints: Empty or stale if the worker/session fails; no ad-spend estimates.
- Roles: `items.view`.
- Evidence: `app/live/(shell)/ads/page.tsx`, `lib/data/counts.ts`.

### F-35 — CSV import/export
- Status: WORKING
- What it does: Exports items/analysis/share data as CSV; imports items or analysis documents where the UI offers it.
- Problem: Teams live in spreadsheets and need an escape hatch.
- Inputs → outputs: Filters/analysis → CSV; CSV → items/analysis (validated).
- Depends on: `/api/export/*`, `/api/analysis/*`, `lib/analysis/document.ts`.
- Constraints: Import schema is bounded; malformed files must be rejected; no bulk image/media transfer.
- Roles: `exports.run`; import may require `items.manage`.
- Evidence: `app/api/export/*`, `lib/analysis/document.ts`, workbench import UI.

## M6 — Analysis and content

### F-36 — Analysis workbench
- Status: WORKING
- What it does: Evidence library and search, selected evidence, findings and compare tabs, business action, suggested keywords, coverage gaps, output/context, revision history, import/export, and save with conflict detection.
- Problem: Turning rows into a defensible answer is the hard part.
- Inputs → outputs: Selected items + notes → analysis revision; import → new revision.
- Depends on: `analyses`, `analysis_revisions`, `save_analysis_revision`, `components/live/workbench.tsx`.
- Constraints: Manual analysis; bounded document; stale revision returns a conflict; workspace-scoped.
- Roles: `items.view` to read; `items.manage` to save/write.
- Evidence: `app/live/(shell)/analysis/page.tsx`, `components/live/workbench.tsx`, `docs/db.md`, tests.

### F-37 — AI conclusion, SWOT, content, plan
- Status: WORKING / conditional
- What it does: Generates issues/risks/suggestions, SWOT-style analysis, item content drafts, and plan steps via Gemini, with fixture and rule-based fallbacks.
- Problem: Blank-page problem and first-draft speed.
- Inputs → outputs: Items/terms/business profile → structured draft; errors → fallback.
- Depends on: `lib/ai/provider.ts`, `lib/ai/store.ts`, `GEMINI_API_KEY`, 20/day quota.
- Constraints: 15s timeout; 12 items/12 terms per prompt; quota; output must be reviewed.
- Roles: `items.view`/`items.manage` depending on the surface.
- Evidence: `lib/ai/provider.ts`, `lib/ai/quota.ts`, tests `ai_conclusion`, `analysis_*`.

### F-38 — Content ideas and drafts
- Status: WORKING
- What it does: Generates content drafts from an item, a finding, or a keyword, with style/format choices; supports copy and use in the plan.
- Problem: A team needs post-ready starting points.
- Inputs → outputs: Item/finding + style/format → draft text.
- Depends on: `ai_outputs` (`content` kind), provider, Ideas page.
- Constraints: Thai/English quality depends on the model; quota; no auto-publish.
- Roles: `items.manage` for generation/storage.
- Evidence: `app/live/(shell)/ideas/page.tsx`, `lib/ai/provider.ts`, `docs/db.md`.

### F-39 — Content plan
- Status: WORKING
- What it does: Three steps — strategy, pillars, calendar — with persistence, highlights, and AI assistance.
- Problem: Research must become a plan the team can execute.
- Inputs → outputs: Business context + findings → strategy/pillars/calendar.
- Depends on: `plan` AI outputs, Plan page, `plan-*` tables/state (see code).
- Constraints: It is a content plan, not a subscription plan; no automatic publishing; no calendar sync.
- Roles: `items.manage`/workspace members.
- Evidence: `app/live/(shell)/plan/page.tsx`, tests.

### F-40 — Client share summary
- Status: WORKING
- What it does: Renders a read-only Thai client page with highlights, terms, and ideas; optional downloads; expiry and revocation.
- Problem: A client needs the answer, not a login.
- Inputs → outputs: Share token + keyword scope → summary page.
- Depends on: `workspace_shares`, share route, `summary.css`.
- Constraints: Token secrecy; expiry; no interactive analysis; download setting.
- Roles: `sharing.manage` to create; anyone with the link to view.
- Evidence: `app/share/[token]/page.tsx`, `lib/workspaces/shares.ts`, `tests/node/*share*`.

## M7 — Settings, usage, and operations

### F-41 — Settings hub
- Status: WORKING
- What it does: Account, password, search profiles, business profile, recent jobs, data, export/import, device sessions, cleanup, sources, and workspace management.
- Problem: One place to configure the workspace and recover from mistakes.
- Inputs → outputs: Form actions → updated settings/jobs.
- Depends on: `settings/page.tsx`, server actions, permissions.
- Constraints: Owner-only sections; destructive actions confirm.
- Roles: Owner/admin; some sections all members.
- Evidence: `app/live/(shell)/settings/page.tsx`, tests.

### F-42 — Usage, quota, and limits
- Status: WORKING
- What it does: Topbar workspace DB-footprint bar; 20 AI calls/day/workspace; 3 owned + 2 shared workspace caps; 7-day trash retention.
- Problem: Keep the shared service usable and predictable.
- Inputs → outputs: Usage RPC + quota row → bar; AI calls → count/limit.
- Depends on: `workspace_usage()` RPC, `ai_outputs` usage row, limits helpers.
- Constraints: Byte footprint is an estimate; AI limit is soft under concurrency; no billing entitlement.
- Roles: All members see usage; owner manages limits.
- Evidence: `lib/data/usage.ts`, `lib/ai/quota.ts`, `docs/db.md`.

### F-43 — Device agent
- Status: DISABLED in production / runtime exists
- What it does: Pairing, heartbeat, token rotation, job claim/complete, source readiness, pause/revoke for a customer machine.
- Problem: Run browser collectors on the customer's network/session without a central worker.
- Inputs → outputs: Pairing code → device; job → result.
- Depends on: device-agent tables/functions, Windows runtime, machine API.
- Constraints: Customer-device collection is disabled in production; all agent tables are service-role only.
- Roles: Owner/admin; device.
- Evidence: `docs/db.md`, `backend/device_agent/*`, `app/join/device/page.tsx`, `packaging/`.

### F-44 — Operational variants and health
- Status: WORKING (internal)
- What it does: Prod, mockup, retired live; health endpoint; request IDs; fail-closed gates; CI.
- Problem: Demo safely, protect prod, and keep a rollback path.
- Inputs → outputs: `APP_VARIANT` → behavior; health → worker status.
- Depends on: `lib/variant.ts`, `proxy.ts`, deployments, CI.
- Constraints: Mockup never writes; live retired except health; no deploy step in CI.
- Roles: Operator.
- Evidence: `docs/deploy.md`, `proxy.ts`, `tests/node/css_loading.test.cjs`, CI.

## Module dependency summary

Access (F-01–F-06) → Workspaces (F-07–F-12) → Sources/Collection (F-13–F-27) → Items (F-28–F-35) → Analysis/Content (F-36–F-40) → Sharing (F-11/F-40). Settings/usage/ops (F-41–F-44) cut across. AI (F-37/F-38/F-39) depends on items and quota; sharing depends on analyses/items; billing does not exist.
