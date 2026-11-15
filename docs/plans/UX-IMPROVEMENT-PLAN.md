# UX improvement plan

Status: **implemented 2026-11-15 (v1.1)**. All six phases shipped as separate commits with
their own tests, typecheck/build and screenshot checks; the decision defaults D1–D5/D7 were
approved by the owner before Phase 1. Follow [AGENTS.md](../../AGENTS.md) for future changes;
this file now records what shipped and what was deliberately left out.

**Explicitly out of scope: the locked-menu feature.** The **Content Calendar** and **Reports**
entries, their styling, visibility, ordering, and roadmap are not touched by any item below.
"Locked menu" also means no new locked entries and no removal of those two.

Out of scope as well: auto collection (removed by owner decision), new dependencies, schema
or RLS changes unless called out for approval, and rewriting the mock art direction.

## 1. What this product is for

TrendRail is a **keyword research workspace for a Thai marketing agency**, not a generic
analytics dashboard. From [README](../../README.md) and [ARCHITECTURE](../ARCHITECTURE.md):

| Variant | Who uses it | Job |
|---|---|---|
| `prod` | Owner / agency staff (ITOPPLUS) | collect manually, research, curate, export |
| `live` | Client / public | read-only review of collected work |
| `mockup` | Prospect | demo of the product vision |

Jobs to be done, in priority order:

1. **Weekly content research per client/keyword** — what is new, what is trending, what to
   make next.
2. **Ad creative and source monitoring** — which channels work, what competitors run.
3. **Package results for the next step** — CSV / AI analysis export, archive the keepers.
4. **Share a read-only view** with a client.

Current data reality that the UX must stop hiding: 357 items across 17 keywords; GNews is the
only live collector; legacy YouTube/TikTok/Ads rows are old; ads last saved days ago; GDELT
is rate-limited; collection is manual-only; 0 archived items (archive/trash rarely used).

## 2. Problems this plan solves

IDs are used by the work items in section 6. Severity: P1 = blocks the core job, P2 = slows
it down or misleads, P3 = polish.

| ID | Sev | Problem | Evidence |
|---|---|---|---|
| X1 | P1 | No "start of work" screen; Overview is an aggregate dashboard, not a research session | current Overview |
| X2 | P1 | Numbers mislead: "Score" = YouTube views, "Signal points" = summed views, "Average score" = average views, donut looks like "100% YouTube data" | Overview KPI cards |
| X3 | P1 | No shared keyword/profile/date context; each page must re-filter | Items/Terms/Overview |
| X4 | P1 | Freshness and trust are hidden; no "updated X ago" outside Sources, technical health wording | all pages |
| X5 | P1 | `live` is the owner dashboard for the public: 357 mixed items, no client summary, no scope | live variant |
| X6 | P2 | History/navigation does not match jobs: Sources is first-class, Ads/Archive are mixed in | sidebar |
| X7 | P2 | Language is mixed (English chrome, Thai filters/notes) | Items, Terms, Archive, patch notes |
| X8 | P2 | Mockup demonstrates features that are not shipped (CRM, Competitors, Tasks, Goals) | mock `/` |
| X9 | P2 | Collection feedback is page-local: leaving the page loses job progress; cancel lives only in Settings | FetchStrip, JobStatus, settings |
| X10 | P3 | Empty states and first-run guidance are thin; no skeleton while data loads | several pages |
| X11 | P3 | Mobile client view is table-first and long | 390px screens |
| X12 | P3 | Accessibility: chart labels, focus order, live-region feedback, print/share | audit |

Not planned here: locked-menu changes (see top), visual redesign of brand/art, new collectors.

## 3. Target experience

**North star:** open TrendRail and in one screen know *what client/keyword I am looking at,
what is new since last time, and what to do next*.

Proposed home ("Research snapshot"), text wireframe:

```
[ Context bar: Client/Profile ▾ | Keyword ▾ | Date range: 7/30 days | Updated 2h ago ]
[ New since last visit: 12 items · 3 sources · 2 repeated themes ]
[ Featured this week: 5 cards (source, title, date, channel, why it matters, open/export) ]
[ Themes: Top terms for this scope, with new vs existing ]   [ Ideas: 3 repurpose prompts ]
[ Data health: sources that fed this scope, freshness, manual-collect note ]  [ Export ]
```

Client view (`live`) uses the same shell but: client name/scope, no owner controls, plain
language, update time, print/share, and no raw diagnostics.

## 4. Principles and constraints

1. **Task first, dashboard second.** Every screen answers: what scope, what changed, what to do.
2. **One global context.** Profile/client + keyword + date range + "updated" are set once and
   carried through Items, Terms, Ideas, Ads, and the home.
3. **Honest metrics.** Never sum different units; name values for what they are; explain
   per-platform coverage; no fake averages.
4. **Show freshness.** Every data screen states when it was last collected and what is missing.
5. **Manuals are explicit.** Collection is manual-only; say so and make the action obvious in
   `prod` and absent in `live`.
6. **Audience split.** Owner (dense, actionable), client (summary, shareable), demo (vision but
   labelled). Same tokens, different density.
7. **Thai-first copy**, technical nouns stay English (CSV, keyword, source names).
8. **Tokens only.** All new styles use `apps/web/public/assets/css/variables.css`; no new
   palette, no hard-coded colours, radius, or shadows outside tokens.
9. **Small phases, small diffs.** One phase = one review + one commit (or a few), each with
   screenshots and checks.
10. **No new dependency, no schema change** without a separate approval; the client view must
    work with the existing anon `live_*` views.

## 5. Metric language (proposal to approve)

| Today | Problem | Proposed |
|---|---|---|
| "Score" | it is views on YouTube, 0 elsewhere | **Reach** with the unit shown: `1,627,763 views` or `—` |
| "Signal points" | sum of heterogeneous views | **Total reach · YouTube only** or per-platform rows |
| "Average score" | average of raw views | **Average reach per item** with the same unit |
| Donut "share by source" | sums views; shows 100% YouTube | **Share of collected items by source** (counts, not views) + note |
| Top terms "Words ≥ 4 characters" | wrong for Thai | **Thai/English word counts** (already segmented; update note) |
| Items table "Metric" | mixed units | column **Reach** with value+unit; engagement in a second line where present |

Also: per-source cards state their unit; if an item has no metric, show `—` and never treat it
as zero in averages.

## 6. Work plan by phase

Effort: **S** ≤ half day, **M** 1–2 days, **L** 3+ days (for sequencing only, not commitments).

### Phase 0 — Plan polish and decisions (this phase)

- **P0.1** Review this plan, answer the decision log (section 11), adjust ordering.
- **P0.2** Produce text wireframes for the home snapshot, client summary, and context bar.
- **P0.3** Confirm metric language (section 5) and language policy.
- **Deliverable:** approved plan + wireframes. **No code before this is signed off.**

### Phase 1 — Honest data and freshness (quick wins)

**Status: implemented 2026-11-15 in v0.6.** Delivered P1.1–P1.6: Reach-based metrics
per platform, item-count source mix, "อัปเดต X ที่แล้ว" in the shell, plain-language source
status for `live`, exports on the home and items screens, loading skeletons and actionable
empty states, and a Thai-first pass over the live shell and the main research pages.

| ID | Change | Files (expected) | Acceptance | Size |
|---|---|---|---|---|
| P1.1 | Rename/re-explain metrics per section 5; add `title`/tooltip copy; replace misleading averages and donut semantics (counts) | `app/live/page.tsx`, `components/live/charts.tsx`, `lib/data/live.ts` | no summed mixed units; every number has a unit and tooltip; light/dark screenshots | M |
| P1.2 | Add "Updated X ago" to the live shell; compute from latest `created_at`/`source_status`; stale tone after 48h | `app/live/layout.tsx`, new small server component, `lib/data/*` | every page shows freshness; matches DB latest within a minute | S |
| P1.3 | Plain-language source health in `live` (owner keeps diagnostics in `prod`); hide technical counters from public | `app/live/sources/page.tsx`, `lib/data/source-health.ts` | client-visible copy explains status without collector jargon | S |
| P1.4 | Make Export CSV / AI analysis prominent from home and items (one primary action, not hidden in details) | `app/live/page.tsx`, `app/live/items/page.tsx` | export reachable in ≤1 click from home; existing URLs unchanged | S |
| P1.5 | First-load skeletons + better empty states with one next action | shared components + CSS | no layout jump; empty state says exactly what to do next | M |
| P1.6 | Language pass on touched screens (Thai-first per decision) | items/terms/archive/sources copy | no mixed-language toolbar remains in touched screens | S |

### Phase 2 — Global context bar and Research snapshot home

**Status: implemented 2026-11-15 in v0.7.** Delivered P2.1–P2.4: a URL-persisted context
bar (profile/keyword/range + updated chip), the home rebuilt as a research snapshot (new
since last visit with a local "mark read", featured items, themes, real-item ideas, source
mix, exports), and scope links that carry keyword/range into Items, Terms, and Ideas
(Items maps `days` to its date filter). No schema or server state added.

| ID | Change | Acceptance | Size |
|---|---|---|---|
| P2.1 | Context bar: profile/client (prod), keyword, range (7/30/all), updated; persisted in the URL, defaults from first profile/keyword | changing scope updates all screens through links; refresh keeps scope; no server state | M |
| P2.2 | Home becomes "Research snapshot": new items since last visit, featured items, themes, ideas, health, export | home answers the 4 questions in section 3; no KPI-only cards left | L |
| P2.3 | "New since last visit": persisted `localStorage` timestamp per scope, with a visible reset; falls back to latest 20 | works without schema; labelled honestly | S |
| P2.4 | Keyword switcher in the header for both home and Items | ≤2 clicks to any tracked keyword | S |

Depends on Phase 1 metric language. This is the main structural change and needs review after
implementation on a preview deployment.

### Phase 3 — Keyword-scoped research flows

**Status: implemented 2026-11-15 in v0.8.** Delivered P3.1–P3.5 (scope badges stay global
totals): a shared `resolveScope` + ContextBar across Home/Terms/Ideas, exact `keyword`
filtering in Items with scoped exports, period-over-period term trends (new/rising) via
`getSummary({offsetDays})` + `termTrends`, item-linked idea formats, a stale-ads gate, and
sidebar/mobile nav links that preserve keyword/range/profile.

| ID | Change | Acceptance | Size |
|---|---|---|---|
| P3.1 | Items/Terms/Ideas/Ads inherit context bar (profile/keyword/range); remove duplicated filters or keep as advanced | selecting a keyword or range changes all scoped pages consistently | M |
| P3.2 | Terms: compare current vs previous equal window, mark **new** / **rising** | a term shows new/rising badges with an explanation; still token-styled | M |
| P3.3 | Ideas: derive from real items with formats (short/blog/FAQ) and a "use this item" link; Thai copy | no fake templates; each idea references an item | M |
| P3.4 | Ads: demote to secondary nav or show a freshness gate when older than 48h | ads never look live when stale; action to refresh explained | S |
| P3.5 | Add scoped counts/labels to sidebar badges (items per scope) | badges match the selected scope | S |

### Phase 4 — Client view for `live`

**Status: implemented 2026-11-15 in v0.9.** Delivered P4.1–P4.4: the live shell moved into
an `(shell)` route group so `/live/summary` renders standalone; the client scope comes from
`LIVE_CLIENT_KEYWORDS` / `LIVE_CLIENT_NAME` / `LIVE_CLIENT_DAYS` (Vercel env, no schema) and
shows a setup notice when unset; the page has print/PDF and copy-link actions, `robots:noindex`,
and a print stylesheet. Live stays anon `live_*` reads only.

| ID | Change | Acceptance | Size |
|---|---|---|---|
| P4.1 | Scope model for client view: keyword whitelist from owner-managed config (no schema) or optional approved table | client sees only agreed keywords; no personal identity, no owner diagnostics | M |
| P4.2 | New client summary route (e.g. `/live/summary`) with context, updated time, featured items, themes, ideas, print/share | works with anon `live_*` views only; no auth bypass | L |
| P4.3 | Print stylesheet / share link affordance (no dependency) | print produces a clean one-page summary; URL shareable | S |
| P4.4 | Decide whether client view can export (live proxy is read-only); otherwise show "owner provides export" | no write path in `live` | S |

Requires decision D2 and a small amount of owner configuration. No schema change if the
keyword whitelist lives in a `live` deployment env/config; otherwise a schema approval is
needed and the plan pauses for it.

### Phase 5 — Collection feedback anywhere

**Status: implemented 2026-11-15 in v1.0.** Delivered P5.1–P5.3: a shell-wide
`JobIndicator` (prod only) discovers queued/running jobs from `/api/jobs/active`, polls
`/api/jobs/[id]` every 2.5 s, shows a progress chip with an inline cancel for collect jobs,
and raises a completion/error/cancel toast with a link back to the affected scope. The
helpers are pure and tested; Settings keeps the job history.

| ID | Change | Acceptance | Size |
|---|---|---|---|
| P5.1 | Global job indicator in the shell (queued/running/done/error, progress) with a link to details | progress visible on every page while a job runs | M |
| P5.2 | Cancel action from the indicator (prod only); keep Settings list as history | cancel works from any page and marks job cancelled | S |
| P5.3 | Result toast/summary with counts and a link to the affected scope | user sees what happened without hunting query params | S |

### Phase 6 — Structure, demo, accessibility, mobile

**Status: implemented 2026-11-15 in v1.1.** Delivered P6.1–P6.5: nav ordered by the research
flow with a library divider (locked menus untouched), a live-only client-summary link, the
mockup labels only the unshipped demo views as Planned, accessibility fixes (`aria-current`,
chart alt text, nav focus rings, reduced motion), the mobile nav follows the new order, and
lightweight JSON usage events (`collect_started`, `refresh_started`, `export_items`,
`export_analysis`, `client_summary_view`) log without cookies or IPs.

| ID | Change | Acceptance | Size |
|---|---|---|---|
| P6.1 | Reorder nav by job: Overview, Items, Top Terms, Ideas, Ads, Archive, Sources, Settings; Archive under a library grouping | order matches first use; no broken routes | S |
| P6.2 | Mockup: mark non-shipped tabs as Planned or remove them from the demo, **without touching locked menu entries** | demo matches shipped + planned reality | M |
| P6.3 | Accessibility: focus order, aria-live for job/status, chart alt text, table semantics, skip-link check | keyboard-only pass; axe-style manual checklist | M |
| P6.4 | Mobile client summary-first; table fallbacks; reduce long pages | dark/light 390 screenshots; no horizontal cut | M |
| P6.5 | Measurement: server-side event counters (collect started, export, share view) via existing JSON logs; no analytics dependency | weekly numbers available without adding a vendor | S |

## 7. Data and query notes

- No schema change is planned. Needed reads existing tables/views:
  `items` (latest created_at, counts per keyword/source), `source_status`, `collector_state`,
  `profiles`, and the anon `live_items` / `live_source_status` views for `live`.
- Client scope needs a decision (section 11, D2). Preferred: deployment env whitelist for
  keywords, no schema change. A per-client table/RLS would be a separate approved migration.
- If a query becomes slow at the current scale (~357 items) add an index only after measuring;
  indexes are append-only migrations and need approval.

## 8. Language and copy

- Default: **Thai-first UI copy**, English for product nouns (CSV, keyword, source, GNews,
  GDELT), source labels stay branded.
- One glossary used everywhere: Reach, Engagement, Updated, Collected, Source health, Archive,
  Trash, Export. No half-translated toolbars.
- Patch notes remain Thai; technical docs stay English (repo convention).

## 9. Verification per phase

1. `python -m unittest discover -s tests`, `python -m py_compile ...`, `npx tsc --noEmit`,
   `npm run typecheck`, `npm run build` when web/build files change.
2. `node --test tests/*.test.cjs` plus new tests for lib helpers (metrics, scoping, terms).
3. Screenshot matrix: light + dark at 1440 and 390 for changed pages (Playwright/CDP audit is
   already scripted locally; screenshots are not committed).
4. Variant smoke: `mockup` `/` only, `live` read-only + 403 on writes, `prod` auth + writes.
5. Docs link check for any doc change.

## 10. Measurement

Leading indicators to review after each phase (no analytics vendor):

- collects started/finished per week (jobs table already records this);
- exports per week (CSV and AI markdown requests — count via server logs);
- client summary opens (request count on the route, aggregate only);
- time to find five ideas (manual spot check with the owner);
- staleness: screens/pages opened when data is older than 48h.

## 11. Decision log (needed before Phase 1)

| ID | Decision | Options | Recommended default |
|---|---|---|---|
| D1 | The one job to optimise first | weekly research per client / daily monitoring / ad creative research | **weekly research per client** |
| D2 | Client view and its scope | keep `live` as is / add `/live/summary` with an env keyword whitelist / approved per-client table | **new summary route + env whitelist (no schema)** |
| D3 | Language | Thai-first / bilingual toggle / English-only | **Thai-first** |
| D4 | Metric naming | raw units + honest labels / add normalized 0–100 score | **raw units, no fake score** |
| D5 | Mockup policy | keep full vision / label Planned / remove non-shipped tabs | **label Planned first, remove later if wanted** |
| D6 | Locked menu feature | — | **out of scope (confirmed by owner)** |
| D7 | Phase order | as listed / client view earlier / quick wins only | **Phase 1 then 2 before client view** |

## 12. Next actions

1. Owner reviews this plan and answers D1–D5, D7 (D6 is already closed).
2. I turn the answers into text wireframes (home snapshot, context bar, client summary) and
   refine this file until approved.
3. Only after approval: start Phase 1 in a small branch/commit with screenshots and checks.

Nothing in this document has been implemented yet.
