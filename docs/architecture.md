# Architecture

## System overview

TrendRail serves a Next.js 16 App Router web application (`apps/web/`) on Vercel backed by Supabase Postgres (`supabase/migrations/`). Production (`APP_VARIANT=prod`) is the only writable deployment. The fixture variant (`APP_VARIANT=mockup`) renders identical shell and page components from local fixtures without creating a Supabase client.

## Web routes and navigation

`apps/web/next.config.ts` rewrites `/` to `/live` via `beforeFiles`, keeping `distDir` isolated per dev mode (`.next-mockup` or `.next-local-prod`) and `.next` in production builds. Legacy URLs `/live/analysis`, `/live/ideas`, and `/live/plan` redirect to `/live#raily`; legacy static HTML URLs (`/dashboard-live.html`, `/dashboard.html`, `/app/dashboard.html`) redirect to `/live`.

Dashboard shell routes live under `apps/web/app/live/(shell)/`:

- `/live` — Overview with 12-day collection activity chart, source breakdown, latest item, Live Brief / Lead Studio, competitor URL price check, and Get Started flow.
- `/live/items` and `/live/items/[id]/edit` — collected items library, bulk actions, YouTube view refresh, and item editing.
- `/live/terms` — keyword frequency and trend term rankings.
- `/live/monitor` — competitor offer price monitoring view.
- `/live/ads` — workspace-wide ad creative records.
- `/live/sources` — connected data sources and probes.
- `/live/archive` and `/live/trash` — archived items and soft-deleted items with retention handling.
- `/live/settings` — focused sections resolved by `apps/web/lib/settings-section.ts` (`account`, `workspace`, `share`, `data`, `profiles`, `jobs`, `business`, `brain`, `devices`).

Adjacent web routes under `apps/web/app/`:

- `/privacy` — privacy and cookie notice page.
- `/login` — redirects immediately to `/live` when `OPEN_ACCESS=1` (or `/` in mockup); renders password/OAuth sign-in when auth mode is active.
- `/share/[token]` and `/api/share/[token]/export` — read-only token-gated client sharing surface and export endpoint.
- `/join/[token]`, `/join/[token]/complete`, `/live/join/[token]`, and `/join/device` — invitation claim and device pairing pages used when auth or device modes are enabled.
- `/retired` — static notice page used only by the retired `live` variant.
- `/api/*` — `/api/health`, `/api/jobs/active`, `/api/jobs/[id]`, `/api/export`, `/api/export/items`, `/api/export/analysis`, `/api/analysis/download`, `/api/analysis/export`, `/api/overview/competitor-url`, `/api/overview/competitor-url/daily`, `/api/overview/competitor-url/daily/retry`, `/api/cron/daily-monitor/collect`, `/api/cron/daily-monitor/brief`, `/api/support-chat`, `/api/rail/session`, `/api/rail/index`, `/api/lead/chat`, `/api/lead/todos`, and `/api/agent/v1/*`.

## Request gate and access variants

`apps/web/proxy.ts` matches `/`, `/live`, `/live/:path*`, `/api/:path*`, `/join/:path*`, and `/share/:path*`, stamps `x-request-id` on every response, and emits structured JSON logs. Variant parsing lives in `apps/web/lib/variant-core.ts` and `apps/web/lib/variant.ts`:

- **Open Access (`APP_VARIANT=prod` with `OPEN_ACCESS=1`, default operating model):** `proxy.ts` skips Supabase session verification and passes requests directly when `SUPABASE_USER_ID` is configured (failing closed with HTTP `503` if missing). `getVerifiedUser()` resolves the owner identity (`SUPABASE_USER_ID`), `workspacesEnabled()` returns `false`, and `getOpenWorkspace()` in `apps/web/lib/workspaces/context.ts` resolves the shared owner workspace for all reads, writes, Raily sessions, and Lead Studio state. The shell hides the workspace switcher and user account menu, replaces them with an open-access indicator badge, and redirects `/login` to `/live`.
- **Optional Auth and Multi-Workspace mode (`APP_VARIANT=prod` without `OPEN_ACCESS=1`):** `proxy.ts` validates the Supabase SSR session cookie via `@supabase/ssr` and enforces owner or active workspace membership (`canAppAccess()`). Unauthenticated page reads redirect to `/login`; unauthenticated API writes return `401`; non-members receive `403`. Queue visibility (`Sidebar`, `MobileNav`, `JobIndicator`, and Settings `jobs` section) gates on the `collect.run` permission so `viewer` members never see collection queues. Public exemptions cover `/api/health`, `/api/share*`, `/api/support-chat`, `/api/rail/session`, and Vercel Cron routes (which verify `CRON_SECRET` directly).
- **Mockup (`APP_VARIANT=mockup`):** Serves `/live/*` purely from `apps/web/lib/mock/fixtures.ts` and `apps/web/lib/mock/previews.ts` with no Supabase client. Non-GET/HEAD requests fail with `403` except the cookie-notice Server Action (`next-action`), and `/api/*`, `/share/*`, `/join/*`, and `/live/join/*` redirect to `/`.

## Server layers (`apps/web/lib/`)

- `data/` — workspace-scoped queries and mutations for items, counts, jobs, sources, competitors, and usage.
- `supabase/` — server-only `supabaseAdmin()` service-role client and `@supabase/ssr` session helper.
- `workspaces/` — active workspace resolution (`context.ts`), read/write scoping (`scoped.ts`), selection cookies, role permissions, and slot limits.
- `auth/` — verified user resolution, app access gate, invite redirects, and stale session error handling.
- `collect/` — hosted Search Now runner (`run-fetch.ts`), stdlib web collectors (`sources.ts`), deduplication, merge, and YouTube view refresh (`refresh-views.ts`).
- `ai/` — SenseNova/Gemini provider routing, prompt contracts, output store, and monthly/bucket quota tracking.
- `lead/` — Live Brief snapshot synthesis, workspace todos, daily monitor public signal collection, and structured write envelopes (`<raily-write>`).
- `monitor/` — price monitor view modeling.
- `rail/` - Raily floating chat handler, open Jarvis chat, context snapshots, platform tool registry and tool loop, session resolution, lexical knowledge retrieval, search approval tickets, verifier, safety filters, and usage accounting.
- `integrations/` and `analysis/` — encrypted source key management and analysis revision exports.

## Hosted collection and scheduled jobs

- **Hosted Search Now (`apps/web/lib/collect/run-fetch.ts`):** Triggered from the UI inside Next `after()`, claims an `execution_target=hosted` job row, fails stale abandoned hosted jobs for the workspace, runs stdlib HTTP collectors (`collectYoutube`, `collectGnews`, `collectGoogleTrends`, `collectWikipedia` in `sources.ts`), deduplicates results, and persists items and stats to Supabase. Browser-dependent channels (`tiktok`, `facebook`, `fbads`, `ttads`) are excluded from hosted runs.
- **YouTube view refresh (`apps/web/lib/collect/refresh-views.ts`):** Refreshes public YouTube watch page counts for workspace items and preserves prior saved counts when a source page is unreadable.
- **Vercel Crons (`apps/web/vercel.json`):** Four scheduled GET endpoints authenticate with `Authorization: Bearer <CRON_SECRET>`: `/api/overview/competitor-url/daily` (`0 2 * * *` UTC) and `/api/overview/competitor-url/daily/retry` (`0 4 * * *` UTC) run daily competitor offer checks (`VERCEL_ENV=production` and `COMPETITOR_DAILY_CHECKS_ENABLED !== "0"`), while `/api/cron/daily-monitor/collect` (`30 22 * * *` UTC) and `/api/cron/daily-monitor/brief` (`0 23 * * *` UTC) gather public signals and synthesize daily brief snapshots for recently active workspaces.

## Security boundaries

- Keep `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `INTEGRATION_KEY_SECRET`, `RAIL_INDEX_SECRET`, `SENSENOVA_API_KEY`, and `GEMINI_API_KEY` server-only; never expose them via `NEXT_PUBLIC_`, browser bundles, or committed `.env` files.
- Mockup builds must never import or invoke Supabase clients or write endpoints.

## Dormant in repo

Several legacy or paused subsystems remain in the repository for archival reference or optional local recovery and are inactive in Vercel Open Access production: `apps/worker/` (Node polling worker for historical `execution_target=server` jobs), `backend/` (Python stdlib HTTP server, `collect` worker, research scripts, and `backend/device_agent/`), `packaging/` (Windows PyInstaller/Inno Setup scripts for the paused customer device agent; see [packaging/README.md](../packaging/README.md)), `/api/agent/v1/*` (returns `403 agent_disabled` unless `DEVICE_AGENT_ENABLED=1`), and the retired `live` variant (`/retired`, `LIVE_RETIRED=1`).
