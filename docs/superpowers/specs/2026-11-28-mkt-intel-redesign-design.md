# Marketing intelligence deep research redo + `/platform-overview` — design

## Intent

The owner wants the entire `docs/marketing-intelligence/` package re-researched from scratch against current evidence (market cutoff **October 2026**, not the package's current October 2025), overwritten in place, then a business-overview page built at `/platform-overview` from the refreshed data.

Why: the current package is a read-only audit prepared 2026-11-27. Its market data predates the newest DataReportal release (`Digital 2027: Thailand`, published 4 Nov 2026, data Oct 2026), and several figures changed materially (social identities 56.6M → 70.3M on a methodology change; TikTok 18+ ad reach now >100% of adults; Facebook 50.7M; LINE 56.3M). Rather than patch individual numbers, the owner chose a full redo so every claim, price, ICP, competitor, roadmap, and verification is rebuilt on current evidence.

## Goals

- Re-research **all 12 categories** of `docs/marketing-intelligence/` (product, market, brand-content, seo, growth, conversion, retention, commercial, sales, launch, analytics, roadmap) plus the 4 top-level strategy docs, the 10 CSVs, and the 14 diagrams, with evidence dated October 2026 or later.
- Preserve the package's **evidence standard**: every material finding carries a VERIFIED / INFERRED / HYPOTHESIS / RECOMMENDATION / UNKNOWN label; every external number has a source and observation date; missing data says "No verified data available" instead of estimating.
- Keep the **structural conventions**: no Markdown tables, English only, one source of truth per fact, README as the package index, verification suite at the end.
- Rebuild the **claims registry** (marketing-claims.md + CSV) on current proof status; re-label anything no longer true.
- Refresh the **competitor matrix** with current public prices and observation dates.
- After the research package is verified, build `/platform-overview` from it.

## Non-goals

- No customer interviews, testimonials, usage, retention, or revenue data is invented — these remain "no verified data available" unless evidence exists.
- No application source, database, configuration, or deployment change is made by the research (the `/platform-overview` route is the only app change, and it is a separate deliverable).
- No owner decisions are made for the owner: ICP, offer shape, ad-source investment, public surface, price anchor remain listed as pending in the decision brief.
- No public marketing surface, pricing page, analytics, or conversion tracking is added.
- No changes to `/project-discovery` or other routes.

## Constraints

- Research must reuse the existing file structure and templates; do not invent a new taxonomy.
- Market figures must come from DataReportal `Digital 2027: Thailand` (Oct 2026) or newer; SME figures from OSMEP/Bank of Thailand latest published; competitor prices from live pages with observation dates.
- Product/engineering facts are re-verified against the current repository (revision + dirty tree), not copied from the old package.
- The package stays DRAFT pending owner review; nothing in it is approved positioning, pricing, or launch material.
- `/platform-overview` follows the report-page pattern already agreed: `@layer scoped` CSS reusing `../project-discovery/discovery.css`, data imported from a route-local data module, `robots: noindex`, no Supabase/API calls, and a `smoke_mockup.py` entry.

## Approaches

1. **Parallel domain dispatch — chosen.** Dispatch independent research agents by domain (product, market/ICP, competitor/commercial, brand/claims, workstreams/strategy, roadmap), each writing its own subdirectory and staging its evidence rows, then a single verification agent reconciles the shared CSVs and re-checks the whole package. Tradeoff: fastest and deepest per domain, but every agent must be given the same evidence standard and structural conventions, and the coordinator owns the merge of shared CSV files and the final verification.
2. **Sequential single-session research — rejected.** Highest internal consistency, but far slower; a package this size in one session risks incompleteness and is not an efficient use of the work.
3. **Targeted refresh — rejected.** The owner explicitly chose "new all over again"; a partial refresh would not satisfy the intent and would leave the package internally inconsistent (some Oct 2025 data, some Oct 2026).

## Decisions made here

- **Evidence standard file.** A short `STANDARD.md` at the package root (or an expanded README section) states the label vocabulary, the source+date rule, and the "no verified data" rule, so every agent works from the same definition. It is the contract, not a suggestion.
- **Evidence registry staging.** Each domain agent writes its evidence rows to a staging CSV in `data/reports/staging/` (ignored dir), not directly to `verification/evidence-registry.csv`, so parallel writes never collide. The verification agent merges and dedupes into the final registry.
- **CSV ownership.** `feature-inventory.csv`, `feature-value-matrix.csv` (product agent), `competitor-matrix.csv` (commercial agent), `marketing-claims.csv` (brand agent), `customer-segments.csv`, `channel-opportunities.csv` (market agent), `cost-drivers.csv`, `unit-economics.csv` (commercial), `kpi-registry.csv`, `marketing-backlog.csv` (roadmap agent). One writer per file, never two.
- **Product facts re-verified against repo.** The product agent re-reads the current repository (routes, source registry, limits, tests) and re-derives the 44-feature catalog, modules, roles, business rules, limitations, and gaps rather than copying the old catalog. If the catalog length changed, that is reported, not forced back to 44.
- **Market agent owns the Oct 2026 cutoff.** It pulls DataReportal Digital 2027: Thailand (Oct 2026), latest OSMEP/Bank of Thailand, and updates `market-sizing.md`, `customer-segmentation.md`, `ideal-customer-profiles.md`, and `swot-analysis.md` on current evidence. `customer-research-plan.md` stays a plan (no interviews were run).
- **Commercial agent owns competitor + pricing.** Refreshes `competitor-matrix.csv` from live price pages with observation dates, rebuilds `pricing-and-packaging.md`, `unit-economics.md`, `cost-to-serve.md`, `feature-value-matrix.md`, and `subscription-readiness.md` on the current offer state (still no billing, no paying customer).
- **Brand agent owns claims.** Re-derives `marketing-claims.md` + CSV from current product proof; keeps retired claims retired; adds no new claim without a PROVEN or QUALIFIED status with a visible condition.
- **Workstreams agent owns growth/conversion/retention/sales/launch/seo/analytics.** These are mostly plans and audits on public evidence; they are re-derived against the refreshed market and claims so they do not contradict the new package.
- **Roadmap agent owns the master plan + timelines.** Rebuilds `02-marketing-master-plan.md`, `03-decision-brief.md`, `roadmap/*` and `marketing-backlog.csv` on the refreshed evidence, keeping the pilot-led shape (3 paid pilots before scale) unless the evidence now argues otherwise — any change is flagged, not silently made.
- **Verification agent runs last and independently.** Re-checks file counts, feature IDs, CSV parse, diagram validity, README links, evidence labels, source+date presence, no fabricated customer/revenue numbers, and consistency across categories. It writes `verification/*`.
- **Diagrams.** The 14 Mermaid files are re-generated where the model changed (customer journey, marketing funnel, feature dependencies) and re-validated; unchanged ones are re-verified, not rewritten.
- **Revision + dirty tree recorded.** The new package header records the current repository revision and working-tree state at research time, plus the research date.
- **`/platform-overview` after verification.** Built from the refreshed package using the already-agreed short design (hero, how it works, customers, market, status, what's next, footer; reuse `discovery.css`; import shared facts from route-local data; noindex; smoke_mockup entry). The page's market section uses the Oct 2026 figures and cites the package date.

## Builder-check resolutions

- **Canonical context is in scope (owner decision).** `.agents/product-marketing.md` is included in the redo so the package's declared source of truth does not contradict the refreshed docs. The coordinator owns that file: it is synthesized last from the verified domain output (it is the canonical summary, not a new research source), and the verification agent covers it. The package README keeps linking to it as the single canonical context.
- **Unassigned docs and synthesis (coordinator call).** `market/competitor-analysis.md`, `market/competitive-positioning.md`, and `market/value-proposition.md` stay with the market agent (they are the market/positioning story); the commercial agent owns `competitor-matrix.csv` (prices) as the single writer, coordinating with the market agent so the positioning narrative and the price matrix never disagree. The executive summary (`00-executive-summary.md`), readiness score/rubric (`01-marketing-readiness.md`), and the refreshed `README.md` index are produced in a final synthesis step the coordinator runs after every domain agent finishes — they are not assigned to a domain because they depend on all domain output.
- **Page data consistency (coordinator call).** The `/platform-overview` route-local data module is the single runtime source of the figures the page shows, and a Node test cross-checks that module's market figures against the verified package text so a transcription drift fails loudly. This applies the `/mkt-ins` generated-data precedent to a hand-written module.
- **Stylesheet boundary (coordinator call).** The page reuses existing `discovery-*` classes (`discovery-card`, `discovery-stat-grid`, `discovery-timeline`, `discovery-section`) and adds one small route-local `@layer scoped` companion stylesheet for the few classes with no precedent. No edit to `/project-discovery` and no edit to `discovery.css`.

## What is left to the builder (the research agents and the page builder)

- Exact per-document content within each domain's evidence, the wording of each claim and its condition, competitor price values and dates, diagram contents, and the precise README index.
- The verification agent decides the final checklist and fixes any finding before declaring PASS.
- For the page: exact markup, class names, the data module shape, and which facts to import vs. write inline.

Stop and escalate if: a source conflicts with another (e.g., two public figures disagree), an agent finds the evidence contradicts a previously "proven" claim, a diagram's underlying model changed in a way that changes the story, or the repository revision changed mid-research in a way that invalidates product facts already written.
