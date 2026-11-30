# Architecture

The system and operations sections describe the current implementation. The
[analysis workbench](#analysis-workbench) describes the implemented manual workflow.

## System shape

TrendRail is one dashboard UI served by three deployment variants on Vercel, backed by Supabase,
plus a local Python collector stack and two local workers. Collection is manual-only. There is no
scheduler.

Workers execute jobs after a user starts them; they do not initiate monitoring. Source adapters in
the repository are implementation paths, not guarantees of provider access or useful results.

The pieces:

- `apps/web/` — Next.js 16 App Router UI, the only surface customers see.
- `apps/worker/` — Node worker for legacy `fetch` and `refresh_views` jobs.
- `backend/` — Python stdlib API, storage adapter, collector framework, the Python worker for
  `collect` jobs, and the customer device agent runtime.
- `packaging/` — Windows packaging artifacts for the customer device agent; build output is ignored.
- `legacy/` — the original static UI, still served by the Python API on localhost.
- `supabase/migrations/` — append-only schema history for Postgres, Auth, RLS, and Storage.
- `data/`, `sessions/` — ignored local runtime data, never committed.

## Web application

`apps/web/app/` holds routes. The real dashboard lives in `app/live/(shell)/` and is shared by prod
and mockup: overview, items, ads, archive, ideas, sources, terms, plan, settings, trash, and share.
Auth routes, `/retired`, `/privacy`, read-only `share/[token]`, and health/job/export API routes sit
alongside it. `app/page.tsx` is the public landing dashboard for the default prod build; in mockup
and the retired live code path it redirects to `/live`.

`apps/web/proxy.ts` is the request gate. It selects the variant from `APP_VARIANT`, adds a request
id to every response, and applies the rules for each deployment:

- prod verifies the Supabase session and requires the configured owner or active workspace
  membership; failures close to 503, 401, or 403. `/api/health` and `/api/share*` are exempt.
- mockup serves `/live/*` from fixtures with no login and no Supabase; write and export paths are
  blocked.
- live is no longer deployed. The retained code path is retired by default: `LIVE_RETIRED=1`
  redirects everything except `/retired` and `/api/health`. Rollback mode is read-only and
  uses anon read views.

`apps/web/lib/` holds the layers behind the routes. `data/` reads and writes items, counts, jobs,
sources, usage, and analysis; `supabase/` provides the server-only admin client and the SSR auth
client; `workspaces/` resolves the active workspace, permissions, invites, and shares; `auth/`
verifies identity and access; `ai/` wraps Gemini with fixture and rule-based fallbacks, persistence,
and a daily quota. `variant.ts` is the single source of the writability rule: only prod may write.

`components/live/` holds shell and dashboard UI. The job overlay in `job-indicator.tsx` polls
`/api/jobs/active` through `use-job-progress.ts` and shows percent and an ETA derived from progress
samples. UI copy is Thai source text mapped to English through `lib/i18n.ts`; theme and language are
client islands over server-rendered markup.

`lib/mock/fixtures.ts` is generated from a read-only prod snapshot by
`scripts/generate_fixtures.mjs`. It is fixed data for mockup and offline tests. Do not hand-edit the
generated section, and do not publish prod workspace data into it without approval.

## Collection pipeline

Manual server collection runs through the web app and the owner's workers.

- **Inline on Vercel** — Search Now calls `lib/collect/run-fetch.ts` through Next `after()`.
  Standard-library sources such as `youtube` and `gnews` run in-process, write items, and patch job
  status. Playwright-based sources cannot run there and are re-queued for the local Node worker.
- **Local Python collector** — `backend/collectors/` is a target-driven framework. `registry.py` is
  the allowlist; only `gdelt_doc` and `gnews_search` are enabled, both dry-run by default.
  `quality.py` gates records, `store.py` performs workspace-aware upserts when
  `COLLECTOR_WRITE_ENABLED=1`, and `worker.py` claims `collect` jobs with lease, retry, and cancel.

The Node worker (`apps/worker/src/index.ts`) handles the remaining job kinds. It polls Supabase
`jobs`, heartbeats `worker_status`, claims the oldest `queued` job where `kind != collect`, and
drives the local Python API at `LOCAL_API`. It never creates jobs or fetches on a timer.

The Python API (`backend/server.py` over `backend/api/server.py`) is the local collector endpoint
and also serves the legacy UI. It requires a workspace scope from `SUPABASE_WORKSPACE_ID` or the
`X-TrendRail-Workspace` header and fails closed without one. `backend/db.py` is a urllib PostgREST
adapter that maps JSON-file shapes onto tables, threads workspace scope through a `ContextVar`, and
controls Supabase strictness with `SUPABASE_STRICT`. `backend/playwright_login.py` performs one-time
headed logins for TikTok and Facebook when those collectors are explicitly enabled; sessions live in
`sessions/`.

## Customer device agent

Customer-device collection is disabled in production. The Windows runtime uses the
[machine API protocol](../backend/device_agent/protocol.json). Owner workers claim only server jobs.
See [deployment and reactivation](deploy.md#customer-device-agent) and
[device tables](db.md#customer-device-tables) for operational details.

## Data and tenancy

Supabase is the source of truth. Core tables are items, profiles, keyword_stats, source_status,
connections and integration setup, jobs, worker_status, collector records and state, workspace
tables and shares, AI outputs, and the device-agent tables. RLS scopes member reads to the active
workspace and gates writes by permission. Jobs, worker status, account invites, shares, device-agent
tables, integration setup storage, and the usage RPC are service-role only. The retired live variant
uses disabled anon views. The full schema is in `docs/db.md`; every migration through
`20261120000007_agent_recovery.sql` is applied to the configured production project.

Workspace scope is enforced in three places: the `ContextVar` in Python, the `X-TrendRail-Workspace`
header between workers and the API, and the workspace helpers plus RLS in Next. Every data read adds
the active workspace id. Every write checks permission. Limits are three owned and two shared
workspaces, mirrored in SQL triggers and web helpers.

## Request and job flow

A prod page request goes through the proxy gate, resolves workspace context from cookies and
membership, then reads through the service-role admin client. Writes go through server actions that
re-check permission and workspace scope. Mockup resolves the same components with fixture data and
never opens a database client.

A job starts in the UI or Settings. The worker claims it, sets a lease, heartbeats, and reports
progress. The web poller tracks that id, updates the overlay, and shows a completion toast when the
job reaches a terminal state. Cancellation is a request flag checked by the worker; it is limited to
collect jobs that are still active.

## Deployment topology

Three Vercel projects share the repository and the same UI: prod carries data and writes, mockup
carries fixtures, and live is retired with a health endpoint kept green. There is no `vercel.json`;
Vercel settings live in the dashboard. CI runs lint, format, tests, typechecks, and build but has no
deploy step.

Local development runs two Next processes at the same time: `npm run dev:mockup` serves the
fixture-only dashboard on port 3000, and `npm run dev:prod -- 3001` serves the prod-backed app on
port 3001. An internal `/` → `/live` rewrite gives each port a clean root entry; there is no `/mock`
proxy or path-based variant. The Python API is separate on port 8000. Both workers run on the
owner's machine; health monitoring treats an offline worker as a warning, not a failure.

## Boundaries

- Keep the service-role and Gemini keys server-only; never expose them through `NEXT_PUBLIC_`,
  browser code, or committed env files.
- Never merge variants. Prod alone is writable; mockup never calls Supabase; live stays retired
  except for `/api/health`.
- Fail closed on missing identity, membership, or workspace context.
- Keep fixture data fixed and isolated from prod.
- Append migrations; never edit an applied one.
- Do not add schedulers, new sources, dependencies, auth changes, or public exposure without owner
  approval.
- Browser checks run as a separate headless Playwright process in a temporary location; never attach
  to the owner's browser.

## Analysis workbench

The current manual workflow. A workspace holds a team's analyses. An **analysis** holds one
question, the material selected to answer it, and what the team concluded. Users can do a first
comparison with items they already have, even while the collection workers are offline.

```mermaid
flowchart LR
    Library["Items and Ads"] -->|Select records| Workbench["Analysis in the workspace"]
    Request["User starts Search Now"] --> Library
    Workbench -->|Save revision| DB[("Workspace Postgres")]
    DB -->|Reopen| Workbench
    Workbench -->|Cited finding| Output["Brief, content idea or keyword"]
    Workbench -->|Download analysis| File["Versioned JSON file"]
    File -->|Preview and import a copy| Workbench
    Workbench -->|Export selected table| CSV["CSV for Sheets or Excel"]
```

### What the user works on

1. From Items or Ads, select records and open them together in an analysis. Enter the question once.
   A topic can stand alone. For a comparison, add the relevant businesses and confirm identities
   using details such as branch, account or official URL when available.
2. For ads, start with channel, original copy, main message, offer, observed terms and source link.
   Put the exact supporting passage, dates and native metrics in the source details. The marketer
   can group rows, edit interpretations and add notes. A blank metric stays unknown. A like keeps
   its channel and unit.
3. Save a finding against selected passages. For example, if two selected ads mention “weekday
   lunch”, the finding can describe those two ads and list their channels. A proposed keyword such
   as “office lunch set” carries the marketer's rationale and links back to the finding. The
   marketer can send it to Ideas or save it for a later manual search.

### Storage and ownership

Use the existing Next.js app and workspace Postgres. Keep the library as the current view of
collected items. When a user selects an item, capture the particular passage and source details they
saw. A later source refresh can then be compared with the saved passage. Saving, opening and
exporting an analysis are ordinary workspace operations. A new source search uses the existing
manual job path.

The append-only migration `20261121000000_analysis_workbench.sql` adds two workspace-scoped tables:

- `analyses` identifies the work by workspace and analysis ID. It holds the creator, current
  revision and update time for listing and editing.
- `analysis_revisions` stores a bounded document for each explicit save, keyed by workspace,
  analysis ID and revision. The document contains the question, confirmed context used, selected
  rows and notes, evidence snapshots, findings, derived ideas or keywords, and any coverage gaps.
  Store each snapshot once per document and refer to it by a document-local ID. A snapshot records
  the channel, original URL, excerpt, published time if known, observation time if known, and
  metrics with units when present. Internal item references can provide navigation to the library.

The server reads membership and the active workspace on each operation. Apply workspace RLS and the
existing permissions for viewing, editing, exporting and starting a search. Prod handles writes,
mockup uses offline fixtures, and live stays retired. The service-role function
`save_analysis_revision` validates the request ID replay, locks the analysis row, checks the
editor's expected revision, appends the revision and advances the current revision in one
transaction. A stale editor gets a conflict and keeps their draft. Each revision snapshots the
confirmed business profile and the cited passages, and findings carried into Ideas cite the
analysis, revision and finding so a later profile edit preserves what the team acted on today.

**Analysis assistance.** A user can annotate and save the comparison manually. When they request
suggestions, pass the selected passages, channel labels and confirmed business context to the
existing AI layer. Treat source text as quoted data. Validate the result against the current
selection. An observed keyword must occur in its cited passage. A suggested keyword carries a
rationale and references the finding that prompted it. Missing or foreign references block the
suggestion from being saved. Count mentions within the selected sample and show its size. An unknown
like or view count stays unknown when comparing channels.

### File and spreadsheet contracts

- **Download or open an analysis.** Export one selected revision as UTF-8 JSON with
  `format: "trendrail.analysis"`, `version: 1`, an export timestamp and the portable document.
  Include the quoted material and references needed to reopen it. Omit account identities,
  permissions, credentials and internal storage paths. On import, preview the question, row and
  finding counts, destination workspace and any errors. Validate the format, supported version, file
  and row limits, field types and all local references before writing. Create a new analysis in the
  active workspace with fresh server IDs. Record file import as its origin and preserve the supplied
  attribution separately. A retry of the same confirmed import reuses its request ID. An invalid
  file leaves the workspace untouched. `GET /api/analysis/download` and the `importAnalysis` action
  implement this contract; the pure validation lives in `apps/web/lib/analysis/document.ts`.
- **Export this table.** Write the selected rows and visible columns in their displayed order as a
  UTF-8 CSV. Include a source-link column by default and let the user preview which notes will be
  shared. Reuse the existing CSV escaping and Thai encoding handling. The existing Settings JSON
  contract `social-tracker.items` continues to import and export library items. Its importer
  currently assigns YouTube when the source is missing. Resolve an unknown channel during preview or
  retain it as unknown in the analysis.
  [Existing item import](../apps/web/app/live/%28shell%29/settings/actions.ts) and
  [CSV writer](../apps/web/app/api/export/items/route.ts). `POST /api/analysis/export` implements
  workbench CSV export by reusing that writer.
- **Bring in a team's spreadsheet.** Accept a CSV saved from Sheets or Excel. Map the team's column
  headings to source URL, channel, quoted text and analyst notes. Preview duplicate rows and
  unmapped fields before applying the selection. Rows with insufficient provenance are kept as team
  notes and cannot serve as evidence for a factual finding. The pure importer is
  `apps/web/lib/analysis/csv-import.ts`; the workbench previews before applying.
- **Connect Google Sheets directly.** Start with file exchange. If teams repeatedly export the same
  analysis to Sheets, the next step is a user-triggered export to a new tab in a file the user
  selects. Reuse the table projection and write text as literal values. Check TrendRail export
  permission as well as the user's Google authorization. Google scopes apply at spreadsheet-file
  level. The selected tab is an application choice. Revisit inbound updates or two-way editing when
  pilot users demonstrate a need to reconcile changes in both places.
  [Google authorization scopes](https://developers.google.com/workspace/sheets/api/scopes) and
  [value input options](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption).

The first release provides a file users can keep on their computer and import when connected. A
local database becomes useful if customers need to open, edit and save inside TrendRail throughout a
disconnected session. That decision would add device storage, recovery and reconciliation after
reconnecting.

## Market intelligence

The Overview can turn the saved business profile into a user-started market brief. The owner
describes products, customers, goals, market and competitors once in Settings. The profile stays in
the existing `ai_outputs` profile row; no new profile table is needed.

A pure planner in `apps/web/lib/analysis/market-plan.ts` builds at most four public questions:
discovery, market direction, and up to two confirmed competitors. Goals affect only the comparison
scope key and local ranking; they never enter an outbound query. `web` is used when enabled, while
`gnews` is used only when the market names Thailand. Disabled providers and an unknown market become
visible coverage gaps rather than silent omissions.

A pure executor in `apps/web/lib/analysis/market-run.ts` runs the plan with a hard budget of six
external calls and two calls per question. Identical queries are reused, and recent workspace
evidence is reused only when it came from the same normalized query. Tracking parameters are removed
for matching, and product-size parameters are preserved. Findings carry the source link, publication
or observation date, the question decision, a goal-match marker, and a limitation when the
publication date is unknown. A source adapter error is a failed check, never an empty result.

The Overview server action in `apps/web/lib/analysis/check-market.ts` requires `collect.run` and
claims one row in `market_brief_runs` with the client idempotency key before any provider call. A
finished run replays its stored result; a concurrent claim reports busy. A partial unique index
allows one active run per workspace and scope, and a running row older than ten minutes is failed so
an abandoned tab cannot block the scope forever. A failed or partial check is stored as failed and
never becomes the latest successful baseline. A persistence failure is retried once and surfaced as
a save failure instead of silently losing the findings. The migration
`20261129020000_market_brief_runs.sql` adds the run table and the candidate-decision table, both
workspace-scoped with member read policies and service-role writes. It is local and not applied to
production. The follow-up migration `20261129030000_market_brief_usage.sql` includes both tables in
workspace usage accounting. Each result stores the plan, per-question status, attempts, findings,
gaps, and a comparison with the previous run of the same scope key. The latest successful brief is
readable by workspace members; only `collect.run` members see the run control.

Discovery findings can suggest candidate competitors from public web hosts. A fixed skip list
excludes news, social and directory hosts, and known competitor URLs; a news-only discovery run
yields no candidates. The owner confirms or dismisses a suggestion through `items.manage`. A
confirmation updates the existing `competitors` registry and links its ID; a dismissal writes a
`market_candidate_decisions` row without creating a second registry. Repeated decisions upsert one
row per workspace and candidate key.

The first release does not use model-assisted planning, extract entity names beyond hostnames, claim
opportunities beyond a goal-match marker, or run on a schedule. Those remain separate product and
owner decisions. The manual Search Now path and the existing Analysis workbench are unchanged.

## Related documents

- `docs/db.md` — schema, RLS, and workspace scope.
- `docs/deploy.md` — variants, environment variables, workers, health, and CI.
- `docs/design.md` — visual tokens and design reference.
- `docs/css.md` — cascade layers, stylesheet ownership, and mounting rules.
- `packaging/README.md` — device-agent build, installer, signing, and verification status.
