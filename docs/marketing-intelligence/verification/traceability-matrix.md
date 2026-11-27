# Traceability Matrix

**Purpose:** Connect each feature to the documents that describe it and the evidence that supports it. Evidence IDs are in `evidence-registry.csv`.

## Access and account

- **F-01 Email sign-in** → product profile, feature catalog, business rules, user roles → E-023, E-025.
- **F-02 Google sign-in** → feature catalog, claims → E-025 (observed disabled).
- **F-03 Invite-only** → catalog, rules, signup analysis, conversion audit → E-023, E-024.
- **F-04 Password reset** → catalog, signup analysis → E-025.
- **F-05 Thai/English** → catalog, voice → E-002, E-025.
- **F-06 Theme** → catalog, design → E-002.

## Workspaces

- **F-07 Workspaces** → profile, catalog, rules, pricing → E-003, E-010, E-027.
- **F-08 Switcher** → catalog → E-002.
- **F-09 Roles** → catalog, roles, rules, packaging → E-011, E-012.
- **F-10 Invites** → catalog, roles, signup → E-012, E-027.
- **F-11 Shares** → catalog, use cases, sales → E-003, E-016.
- **F-12 Lifecycle** → catalog, rules → E-003, E-027.

## Sources and collection

- **F-13 Picker** → profile, catalog, sources → E-006.
- **F-14 Health** → catalog, limitations → E-006, E-002.
- **F-15 BYOK/session** → catalog, rules → E-003, E-006.
- **F-16 Availability** → catalog, claims → E-006.
- **F-17 Search Now** → profile, catalog, use cases, plan → E-007.
- **F-18 Jobs** → catalog, architecture, roadmap → E-002, E-007.
- **F-19 YouTube** → catalog, claims → E-008, E-030.
- **F-20 GNews** → catalog, claims → E-008, E-030.
- **F-21 Web search** → catalog, claims → E-009, E-030.
- **F-22 Trends** → catalog, claims, limitations → E-008, E-039, E-040.
- **F-23 Wikipedia** → catalog, limitations → E-008.
- **F-24 TikTok** → catalog, limitations, competitor → E-006, E-002.
- **F-25 FB Ads** → catalog, limitations, claims → E-006, E-037, E-046.
- **F-26 TikTok Ads** → catalog, limitations, claims → E-006, E-038, E-047.
- **F-27 GDELT** → catalog, limitations → E-006, E-002.

## Items

- **F-28 Overview** → profile, catalog, use cases → E-002.
- **F-29 Items** → profile, catalog, business rules → E-003.
- **F-30 Item edit** → catalog, rules → E-003.
- **F-31 Archive/trash** → catalog, rules → E-003.
- **F-32 New-since** → catalog, use cases → E-002.
- **F-33 Terms** → catalog, use cases → E-002.
- **F-34 Ads view** → catalog, limitations → E-006, E-021.
- **F-35 CSV** → catalog, rules → E-002.

## Analysis and content

- **F-36 Workbench** → profile, catalog, diagrams → E-017, E-003.
- **F-37 AI conclusion/SWOT** → catalog, claims, unit economics → E-013, E-014.
- **F-38 AI content** → catalog, claims → E-013, E-014, E-019.
- **F-39 Content plan** → profile, catalog, use cases → E-018.
- **F-40 Share** → catalog, use cases, sales → E-016.

## Settings and operations

- **F-41 Settings** → catalog, business rules → E-022.
- **F-42 Usage/quota** → catalog, rules, commercial → E-010, E-013, E-015.
- **F-43 Device agent** → catalog, limitations, architecture → E-028.
- **F-44 Variants/health** → architecture, deploy, verification → E-002, E-004.

## Marketing conclusions

- **Readiness 20/85** → `01-marketing-readiness.md` → E-001..E-036, E-050.
- **Market 3.31M SMEs / 56.6M social** → `market/market-sizing.md` → E-041, E-042.
- **Competitor prices** → `market/competitor-analysis.md` → E-043..E-045.
- **Ad-source fragility** → `product/product-limitations.md`, claims → E-037, E-038, E-039.
- **No public SEO surface** → `seo/seo-audit.md` → E-026, E-033..E-036.
- **Pricing proposal** → `commercial/pricing-and-packaging.md` → E-043..E-045, E-049.
- **Master plan** → `02-marketing-master-plan.md` → all of the above.

## Verification

- Skill installation → `verification/skill-installation-report.md` → installer output + commit hashes.
- Feature count → `verification/final-verification-report.md` → 44 IDs.
- CSVs parse → final report.
- Diagram syntax → final report.
- Source integrity → final report.

## Gaps

- No customer evidence maps to ICP or WTP; those rows are hypotheses, not traceable facts.
- No analytics/funnel evidence exists; all funnel metrics are UNKNOWN.
- No cost-to-serve evidence; unit economics are formula illustrations.
