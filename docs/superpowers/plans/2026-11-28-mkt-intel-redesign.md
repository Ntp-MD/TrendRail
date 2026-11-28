# Marketing Intelligence Deep Research Redo + `/platform-overview` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-research the entire `docs/marketing-intelligence/` package against October-2026 evidence, overwrite it in place, then build a business-overview page at `/platform-overview` from the refreshed data.

**Architecture:** Parallel domain dispatch. Each research agent owns one subdirectory (and its CSVs) as the single writer, stages evidence rows outside the package, and follows a shared evidence contract. The coordinator merges CSVs and writes the synthesis docs after all domains finish; a separate verification agent re-checks the whole package. Then the page is built reusing `discovery.css` with a route-local data module and a consistency test.

**Tech Stack:** TypeScript/Next.js App Router (route, tests), Python (smoke/audit), Node (test runner), Markdown/CSV/Mermaid (the package).

**Spec:** `docs/superpowers/specs/2026-11-28-mkt-intel-redesign-design.md`

## Global Constraints

- **Evidence label vocabulary:** every material finding carries exactly one of VERIFIED / INFERRED / HYPOTHESIS / RECOMMENDATION / UNKNOWN.
- **Source + date rule:** every external number has a source name, URL, and observation date; missing data reads "No verified data available", never an estimate.
- **Market cutoff:** market figures come from DataReportal `Digital 2027: Thailand` (published 4 Nov 2026, data Oct 2026) or newer. SME figures from latest published OSMEP/Bank of Thailand. Competitor prices from live pages with observation dates.
- **No tables in `.md`:** matrices live in CSV or list form only.
- **English only:** all `.md` content in English.
- **One source of truth per fact:** never duplicate a figure between two documents; import or reference it.
- **One writer per file:** no two agents write the same file. CSV ownership is fixed per task.
- **Package stays DRAFT:** nothing written is approved positioning, pricing, or launch material.
- **Product facts re-verified, not copied:** the product agent re-reads the repository and re-derives the feature catalog; a changed count is reported, not forced back to 44.
- **Package records revision + dirty tree + research date** at the research time in the header.
- **Page rules:** `@layer scoped` route stylesheet, reuse `discovery-*` classes, no edit to `/project-discovery` or `discovery.css`, `robots: noindex`, no Supabase/API calls, `smoke_mockup.py` entry.

## Review Focus

- **Methodology-change caveat:** the social-identities figure (70.3M) is not comparable to 2025 (56.6M) due to a DataReportal methodology change; the page and the package must carry the caveat, not a bare number.
- **>100% reach figure:** TikTok 18+ ad reach (70.3M, >100% of adults) is published "as is" by DataReportal; it must be footnoted wherever shown.
- **Unpublished-price rule:** proposed prices (Pilot ฿4,900, Starter ฿990, Team ฿2,990, Agency ฿4,990) are hypotheses and must read "proposal / not published" everywhere.
- **Retired claims:** "leads", "real-time", "all platforms", "free", "80% time saved" never appear on the page or in approved copy.
- **Stale canonical context:** `.agents/product-marketing.md` must match the refreshed package, or every downstream marketing task reads 2025 data.

---

### Task 1: Write the shared evidence contract

**Files:**
- Create: `docs/marketing-intelligence/STANDARD.md`

**Interfaces:**
- Consumes: nothing.
- Produces: `STANDARD.md` — the evidence contract every later agent reads. Defines the five labels, the source+date rule, the "no verified data available" rule, and the structural conventions (no tables, English, one truth per fact, DRAFT status).

- [ ] **Step 1: Write `STANDARD.md`**

The file states, in prose, the five evidence labels with a one-line definition each, the rule that every external figure carries source + URL + observation date, the rule that missing data reads "No verified data available", and the structural conventions from Global Constraints (no tables, English, one truth per fact, DRAFT, no fabrication). Each rule references the constraint line it implements.

- [ ] **Step 2: Verify it exists and is English-only, no tables**

Run: `node --test tests/node/mkt_intel_redo.test.cjs` (added in Task 9 — for now, manual check)
Expected: file present, no `|`-table blocks, no Thai body text.

- [ ] **Step 3: Commit**

```bash
git add docs/marketing-intelligence/STANDARD.md
git commit -m "docs(mkt-intel): add evidence contract standard"
```

---

### Task 2: Product agent — re-verify the product against the current repository

**Files:**
- Own (rewrite): `product/*.md` (10 docs: product-profile, as-is-tor, functional-scope, modular-feature-catalog, feature-benefit-matrix, business-rules, user-roles, use-cases, product-limitations, implementation-gaps)
- Own (rewrite): `data/feature-inventory.csv`, `data/feature-value-matrix.csv`
- Own (re-verify/re-generate): `diagrams/system-context.mmd`, `system-architecture.mmd`, `modular-features.mmd`, `data-flow-level-0.mmd`, `data-flow-level-1.mmd`, `entity-relationship.mmd`, `feature-dependencies.mmd`, `business-workflow.mmd`, `sequence-search-now.mmd`, `sequence-analysis.mmd`, `integration-map.mmd`
- Staging: `data/reports/staging/product-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md` (Task 1).
- Produces: the product docs + 2 CSVs + 11 diagrams; staged evidence rows; the current repository revision + dirty tree; the feature-catalog count (for Task 8 synthesis and Task 9 verification).

- [ ] **Step 1: Re-verify repository facts**

Read the current repository (routes, source registry, limits, roles, jobs, AI quota, exports, tests, deployments, revision). Record revision + dirty tree + research date. If any product fact moved (e.g. feature count, version, source availability), record the change — do not force the old value.

- [ ] **Step 2: Rewrite the 10 product docs from re-verified facts**

Each doc follows `STANDARD.md`. `product-profile.md` records version, stage (invite-only beta, no billing), category, and the verified/partial/missing split. The catalog's IDs start at F-01 and are contiguous; if the count changed, note it explicitly rather than padding.

- [ ] **Step 3: Regenerate `feature-inventory.csv` and `feature-value-matrix.csv`**

Same rows and columns as the rewritten catalog; one row per feature ID; values tiered as before unless evidence changed. BOM UTF-8 for spreadsheet compatibility (as the current files are).

- [ ] **Step 4: Re-verify or regenerate the 11 product/system diagrams**

Mermaid files: valid diagram type, balanced delimiters. Regenerate any whose underlying model changed (feature deps, data flow); leave unchanged ones re-verified. If a diagram's story changed materially, record it for the coordinator.

- [ ] **Step 5: Stage evidence rows**

Append the product agent's evidence rows to `data/reports/staging/product-evidence.csv` with columns: evidence_id, feature_id, label, source, source_url, observed, claim, detail. One row per material finding. Never write the final registry.

- [ ] **Step 6: Verify — CSVs parse, labels valid, no tables, English**

Run: `node --test tests/node/mkt_intel_redo.test.cjs` (added in Task 9 — for now, manual checks)
Expected: both CSVs parse as UTF-8 with BOM; every label ∈ {VERIFIED, INFERRED, HYPOTHESIS, RECOMMENDATION, UNKNOWN}; no `|` tables; no Thai body.

- [ ] **Step 7: Commit**

```bash
# Staging lives under the gitignored data/reports/ and is never committed.
git add docs/marketing-intelligence/product docs/marketing-intelligence/data/feature-inventory.csv docs/marketing-intelligence/data/feature-value-matrix.csv docs/marketing-intelligence/diagrams
git commit -m "docs(mkt-intel): re-research product against current repository"
```

---

### Task 3: Market agent — market, ICP, positioning, segmentation

**Files:**
- Own (rewrite): `market/*.md` (8 docs: market-sizing, customer-segmentation, ideal-customer-profiles, swot-analysis, competitor-analysis, competitive-positioning, value-proposition, customer-research-plan)
- Own (rewrite): `data/customer-segments.csv`, `data/channel-opportunities.csv`
- Own (re-generate): `diagrams/customer-journey.mmd`, `customer-lifecycle.mmd`, `marketing-funnel.mmd`
- Staging: `data/reports/staging/market-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md`; DataReportal Digital 2027: Thailand (Oct 2026); latest OSMEP/Bank of Thailand; the market agent's own competitor-analysis (positioning story — do not read the commercial agent's CSV).
- Produces: market docs + 2 CSVs + 3 diagrams; staged evidence rows; the Oct 2026 headline figures (for the page and synthesis).

- [ ] **Step 1: Pull current market evidence**

Fetch DataReportal Digital 2027: Thailand (Oct 2026) and the latest OSMEP/Bank of Thailand SME figures. Record source URL + date for each. Note the methodology-change caveat on social identities and the >100% caveat on TikTok 18+ reach.

- [ ] **Step 2: Rewrite the 8 market docs from current evidence**

`market-sizing.md` uses the Oct 2026 figures with the methodology caveat. `customer-segmentation.md` and `ideal-customer-profiles.md` stay hypotheses (no interviews) but are re-derived on the current market. `competitor-analysis.md`, `competitive-positioning.md`, and `value-proposition.md` are the market/positioning story. `customer-research-plan.md` remains a plan (no interviews were run) and states that plainly.

- [ ] **Step 3: Regenerate `customer-segments.csv` and `channel-opportunities.csv`**

Same shape as before; rows re-derived on current market. BOM UTF-8.

- [ ] **Step 4: Regenerate the 3 market diagrams**

Customer journey, customer lifecycle, marketing funnel — regenerate if the model changed, re-verify if not.

- [ ] **Step 5: Stage evidence rows**

Append to `data/reports/staging/market-evidence.csv` (same columns as Task 2 Step 5).

- [ ] **Step 6: Verify — labels, no tables, English, Oct 2026 source present**

Expected: market figures cite DataReportal Digital 2027 (Oct 2026) or newer; methodology caveat present; no `|` tables; no Thai body; no fabricated customer evidence.

- [ ] **Step 7: Commit**

```bash
git add docs/marketing-intelligence/market docs/marketing-intelligence/data/customer-segments.csv docs/marketing-intelligence/data/channel-opportunities.csv docs/marketing-intelligence/diagrams
git commit -m "docs(mkt-intel): re-research market with October 2026 evidence"
```

---

### Task 4: Commercial agent — competitors, pricing, unit economics

**Files:**
- Own (rewrite): `commercial/*.md` (5 docs: feature-value-matrix, cost-to-serve, unit-economics, subscription-readiness, pricing-and-packaging)
- Own (rewrite): `data/competitor-matrix.csv`, `data/cost-drivers.csv`, `data/unit-economics.csv`
- Staging: `data/reports/staging/commercial-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md`; live competitor price pages (observation dates); the current offer state (still no billing, no paying customer).
- Produces: commercial docs + 3 CSVs; staged evidence rows; the competitor price matrix (single writer — the market agent reads nothing from this file).

- [ ] **Step 1: Refresh competitor prices from live pages**

For each competitor, record the current public price with an observation date. Unverified prices are labeled (not silently carried over). Mark missing prices "No verified data available".

- [ ] **Step 2: Rewrite the 5 commercial docs**

`pricing-and-packaging.md` keeps the offer ladder (Pilot / Starter / Team / Agency) but every price reads as a proposal/hypothesis — none is published. `unit-economics.md` and `cost-to-serve.md` state the no-billing, no-paying-customer baseline and do not invent ARPU, churn, or LTV beyond the arithmetic scenarios. `subscription-readiness.md` reflects the current state.

- [ ] **Step 3: Regenerate `competitor-matrix.csv`, `cost-drivers.csv`, `unit-economics.csv`**

Same shapes as before; rows on current prices/dates. BOM UTF-8. Missing values labeled.

- [ ] **Step 4: Stage evidence rows**

Append to `data/reports/staging/commercial-evidence.csv`.

- [ ] **Step 5: Verify — labels, dates, unpublished-price rule, no fabrication**

Expected: every price has an observation date; proposed prices read "proposal"; no invented ARPU/churn/LTV; no `|` tables; English.

- [ ] **Step 6: Commit**

```bash
git add docs/marketing-intelligence/commercial docs/marketing-intelligence/data/competitor-matrix.csv docs/marketing-intelligence/data/cost-drivers.csv docs/marketing-intelligence/data/unit-economics.csv
git commit -m "docs(mkt-intel): re-research commercial with current prices"
```

---

### Task 5: Brand agent — claims, messaging, brand system

**Files:**
- Own (rewrite): `brand-content/*.md` (8 docs: brand-voice, messaging-framework, marketing-claims, website-copy-drafts, content-strategy, content-calendar, social-media-strategy, creative-direction)
- Own (rewrite): `data/marketing-claims.csv`
- Staging: `data/reports/staging/brand-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md`; the product agent's re-verified capabilities (Task 2) — a claim may ship only if PROVEN or QUALIFIED with a visible condition.
- Produces: brand docs + claims CSV; staged evidence rows; the approved/qualified/retired claims sets.

- [ ] **Step 1: Re-derive the claims registry on current proof**

`marketing-claims.md` + CSV: each claim is PROVEN / QUALIFIED (with condition) / RETIRED / HYPOTHESIS. Retired stays retired (leads, real-time, all platforms, free, 80% time saved). Add no new claim without a PROVEN or QUALIFIED status with a visible condition. Number the approved claims C-01… and the retired C-09… contiguously.

- [ ] **Step 2: Rewrite the other 7 brand docs**

`website-copy-drafts.md` uses only approved/qualified claims and keeps the unpublished-price note on the pricing section. `messaging-framework.md`, `brand-voice.md`, `content-strategy.md`, `content-calendar.md`, `social-media-strategy.md`, `creative-direction.md` re-derived on the current offer and claims.

- [ ] **Step 3: Regenerate `marketing-claims.csv`**

Same shape as before; rows match the rewritten registry (approved, qualified, retired). BOM UTF-8.

- [ ] **Step 4: Stage evidence rows**

Append to `data/reports/staging/brand-evidence.csv`.

- [ ] **Step 5: Verify — claims sync, retired excluded from approved copy**

Expected: `marketing-claims.csv` rows match `marketing-claims.md`; retired claims absent from `website-copy-drafts.md`; no `|` tables; English.

- [ ] **Step 6: Commit**

```bash
git add docs/marketing-intelligence/brand-content docs/marketing-intelligence/data/marketing-claims.csv
git commit -m "docs(mkt-intel): re-research claims and brand system"
```

---

### Task 6: Workstreams agent — growth, conversion, retention, sales, launch, seo, analytics

**Files:**
- Own (rewrite): `growth/*.md` (5), `conversion/*.md` (5), `retention/*.md` (5), `sales/*.md` (5), `launch/*.md` (4), `seo/*.md` (5), `analytics/*.md` (5) — 34 docs total
- Staging: `data/reports/staging/workstreams-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md`; the refreshed market and claims (Tasks 3, 5). These are plans/audits on public evidence, not new customer data.
- Produces: 34 workstream docs; staged evidence rows.

- [ ] **Step 1: Rewrite the 34 docs on the refreshed market and claims**

Re-derive so they do not contradict the new package. `seo/*` notes the current public surface state (login-only, robots/sitemap/llms). `analytics/*` reflects no product analytics installed. `growth/*`, `conversion/*`, `retention/*`, `sales/*`, `launch/*` keep their plan/audit shape but on current evidence. No customer or revenue numbers are fabricated.

- [ ] **Step 2: Stage evidence rows**

Append to `data/reports/staging/workstreams-evidence.csv`.

- [ ] **Step 3: Verify — consistency with market/claims, no fabrication, no tables, English**

Expected: no contradiction with the market or claims tasks; no invented customer/revenue; no `|` tables; English.

- [ ] **Step 4: Commit**

```bash
git add docs/marketing-intelligence/growth docs/marketing-intelligence/conversion docs/marketing-intelligence/retention docs/marketing-intelligence/sales docs/marketing-intelligence/launch docs/marketing-intelligence/seo docs/marketing-intelligence/analytics
git commit -m "docs(mkt-intel): re-research growth and commercial workstreams"
```

---

### Task 7: Roadmap agent — master plan, decision brief, roadmaps

**Files:**
- Own (rewrite): `roadmap/*.md` (4: 30-day-action-plan, 90-day-roadmap, 12-month-strategy, prioritized-backlog), `02-marketing-master-plan.md`, `03-decision-brief.md`
- Own (rewrite): `data/kpi-registry.csv`, `data/marketing-backlog.csv`
- Staging: `data/reports/staging/roadmap-evidence.csv`

**Interfaces:**
- Consumes: `STANDARD.md`; refreshed market, claims, commercial (Tasks 3–5). Keeps the pilot-led shape (3 paid pilots before scale) unless evidence argues otherwise — any change is flagged, not silently made.
- Produces: master plan + decision brief + 4 roadmap docs + 2 CSVs; staged evidence rows; the pending owner-decision list.

- [ ] **Step 1: Rebuild the master plan on refreshed evidence**

`02-marketing-master-plan.md`: AARRR plan and 30/90/12-month roadmaps, pilot-led. If the evidence no longer supports "3 pilots before scale", say so and propose the change — do not silently switch.

- [ ] **Step 2: Rebuild the decision brief**

`03-decision-brief.md` lists the decisions only the owner can make (ICP, offer shape, ad-source investment, public surface, price anchor) and their current recommendation. No decision is taken.

- [ ] **Step 3: Rewrite the 4 roadmap docs and 2 CSVs**

`roadmap/*.md` and `kpi-registry.csv`, `marketing-backlog.csv` re-derived on the refreshed plan. BOM UTF-8.

- [ ] **Step 4: Stage evidence rows**

Append to `data/reports/staging/roadmap-evidence.csv`.

- [ ] **Step 5: Verify — pilot-led shape, decisions listed not taken, CSV parse**

Expected: master plan states pilot-led and flags any deviation; decision brief lists pending decisions with recommendations; both CSVs parse; no `|` tables; English.

- [ ] **Step 6: Commit**

```bash
git add docs/marketing-intelligence/roadmap docs/marketing-intelligence/02-marketing-master-plan.md docs/marketing-intelligence/03-decision-brief.md docs/marketing-intelligence/data/kpi-registry.csv docs/marketing-intelligence/data/marketing-backlog.csv
git commit -m "docs(mkt-intel): re-research master plan and roadmap"
```

---

### Task 8: Coordinator — synthesis docs, canonical context, evidence registry

**Files:**
- Create (rewrite): `docs/marketing-intelligence/00-executive-summary.md`, `docs/marketing-intelligence/01-marketing-readiness.md`, `docs/marketing-intelligence/README.md`
- Create (rewrite): `.agents/product-marketing.md`
- Create (rewrite): `docs/marketing-intelligence/verification/evidence-registry.csv`
- Consumes: all staged CSVs (Tasks 2–7), the feature-catalog count (Task 2), the Oct 2026 market figures (Task 3), the claims sets (Task 5), the pending decisions (Task 7).

**Interfaces:**
- Consumes: the staged evidence CSVs and the outputs of Tasks 2–7.
- Produces: the synthesis docs, the refreshed canonical context, and the merged evidence registry (single final source).

- [ ] **Step 1: Merge the staged evidence CSVs**

Dedupe by evidence_id into `verification/evidence-registry.csv`. If two agents claim the same evidence_id, keep one row and flag the duplicate in the verification handoff. BOM UTF-8. Remove the staging directory after merge.

- [ ] **Step 2: Synthesize `00-executive-summary.md`**

Two pages: what TrendRail is, what is verified, what is not, market and positioning, readiness (from Task 8 Step 3), three highest-priority opportunities and risks, immediate recommendation, what the owner must decide. Every figure cites the source doc.

- [ ] **Step 3: Score `01-marketing-readiness.md`**

Score the 17 readiness dimensions 0–5 each on current evidence, total and percent. Record the rubric. If a dimension's score changed from the previous 20/85, say so and why — do not force the old total.

- [ ] **Step 4: Rewrite the README index**

Categories, files, and links as before, updated to the current inventory; links to `.agents/product-marketing.md` as canonical context; `STANDARD.md` linked at the top.

- [ ] **Step 5: Refresh `.agents/product-marketing.md`**

Synthesize the canonical context from the verified domain output so it matches the package — one source of truth. Mark hypotheses as such. Record version, revision, and research date.

- [ ] **Step 6: Verify — synthesis is consistent, no duplicated figures, links resolve**

Expected: exec summary, readiness, README, and canonical context cite the same figures as the domain docs; every link resolves; no `|` tables; English.

- [ ] **Step 7: Commit**

```bash
git add docs/marketing-intelligence/00-executive-summary.md docs/marketing-intelligence/01-marketing-readiness.md docs/marketing-intelligence/README.md docs/marketing-intelligence/verification/evidence-registry.csv .agents/product-marketing.md
git commit -m "docs(mkt-intel): synthesize summary, readiness, and canonical context"
```

---

### Task 9: Verification agent — independent re-check and final report

**Files:**
- Own (rewrite): `verification/*.md` (assumptions-and-unknowns, traceability-matrix, progress, skill-coverage-matrix, skill-installation-report, stakeholder-review, final-verification-report), `verification/evidence-registry.csv` (already merged in Task 8)
- Test (add): `tests/node/mkt_intel_redo.test.cjs`
- Consumes: the whole package after Tasks 1–8.

**Interfaces:**
- Consumes: the complete package (Tasks 1–8).
- Produces: the verification docs + the redo Node test; PASS/PARTIAL verdict; the page's market figures for the consistency test (Task 10).

- [ ] **Step 1: Add the redo Node test**

`tests/node/mkt_intel_redo.test.cjs` asserts: every `.md` has no `|` table blocks; every label is in the vocabulary; `feature-inventory.csv` IDs are contiguous F-01… with no gaps; all 10 data CSVs parse as UTF-8 with BOM; the 14 Mermaid files have a valid diagram type and balanced delimiters; all README links resolve; `STANDARD.md` exists; and no fabricated customer/revenue string appears in the package.

- [ ] **Step 2: Run it to confirm it passes**

Run: `node --test tests/node/mkt_intel_redo.test.cjs`
Expected: PASS on the refreshed package.

- [ ] **Step 3: Re-check the whole package**

File counts, feature IDs, CSV shapes, diagram validity, README links, evidence labels, source+date presence, no fabricated numbers, category consistency (market vs claims vs commercial), canonical-context match. Fix any finding before declaring PASS.

- [ ] **Step 4: Write the 7 verification docs**

`final-verification-report.md` records the verdict (PASS for the package, PARTIAL for commercial readiness), the reproducible checks and their results, the structural checks, and the remaining work. `progress.md` records the phases and research date. The rest re-derived on the current package. `skill-installation-report.md` and `skill-coverage-matrix.md` are re-verified cheaply and preserved if unchanged.

- [ ] **Step 5: Run the full verification scope**

Run: `node --test tests/node/*.test.cjs`
Expected: PASS (the redo test included, nothing else regressed — the package touches no app code, so the existing suite is unaffected; confirm).

- [ ] **Step 6: Commit**

```bash
git add docs/marketing-intelligence/verification tests/node/mkt_intel_redo.test.cjs
git commit -m "docs(mkt-intel): verify refreshed package and add redo test"
```

---

### Task 10: `/platform-overview` page from the refreshed package

**Files:**
- Create: `apps/web/app/platform-overview/page.tsx`, `apps/web/app/platform-overview/layout.tsx`, `apps/web/app/platform-overview/overview-data.ts`, `apps/web/app/platform-overview/platform-overview.css`
- Modify: `scripts/smoke_mockup.py` (add `/platform-overview` to `PAGES`)
- Test: `tests/node/platform_overview_consistency.test.cjs`

**Interfaces:**
- Consumes: the refreshed package (Tasks 1–9) — figures from `00-executive-summary.md`, `market/market-sizing.md`, `commercial/pricing-and-packaging.md`, `brand-content/marketing-claims.md`.
- Produces: the `/platform-overview` route; a Node consistency test; a smoke_mockup entry.

- [ ] **Step 1: Write `overview-data.ts`**

A route-local module exporting the page's data: hero (product line, version, stage, DRAFT badge), how-it-works (5 steps), customers (3 segments + not-for), market (Oct 2026 figures + methodology caveat), status (verified vs missing), what's next (3 bets + timeline + open decisions), footer. Every figure matches the refreshed package; the methodology caveat and unpublished-price rule are carried.

- [ ] **Step 2: Write the consistency test**

`tests/node/platform_overview_consistency.test.cjs` reads `overview-data.ts` and asserts its market figures (e.g. 70.3M social identities, 67.6M internet, 50.7M Facebook, 56.3M LINE) match the verified package text, and that retired claims and unpublished prices carry the required qualifier.

- [ ] **Step 3: Run it to confirm it fails before the page exists**

Run: `node --test tests/node/platform_overview_consistency.test.cjs`
Expected: FAIL (page data not present or figures mismatch) — write the test to fail on a missing/mismatched figure.

- [ ] **Step 4: Write `page.tsx`, `layout.tsx`, `platform-overview.css`**

`layout.tsx` imports `../project-discovery/discovery.css` and `./platform-overview.css`. `page.tsx` renders the sections from `overview-data.ts` using `discovery-*` classes plus the new route-local classes. `metadata` sets `robots: { index: false, follow: false }` and title "Platform Overview — TrendRail". No Supabase, no API calls, GET/HEAD safe, explicit `type=` on every button, unbroken heading hierarchy.

- [ ] **Step 5: Run the consistency test to confirm it passes**

Run: `node --test tests/node/platform_overview_consistency.test.cjs`
Expected: PASS.

- [ ] **Step 6: Add `/platform-overview` to `smoke_mockup.py` `PAGES`**

`("/platform-overview", "main.platform-overview", "TrendRail")` — the selector and expected text match the rendered page.

- [ ] **Step 7: Verify the route**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`, then `node --test tests/node/*.test.cjs`, then `npm run audit:mockup` against a fresh mockup server.
Expected: tsc no errors; all Node tests pass; audit reports the new route ok and no blocked requests.

- [ ] **Step 8: Commit**

```bash
git add apps/web/app/platform-overview scripts/smoke_mockup.py tests/node/platform_overview_consistency.test.cjs
git commit -m "feat(web): add /platform-overview business overview page"
```
