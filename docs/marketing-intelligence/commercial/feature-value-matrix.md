# Feature Value Matrix

**Source of truth:** `data/feature-value-matrix.csv`. The scores below are copied from that file; do not edit one without the other.

**Scoring:** customer value 1-5 (how directly it answers a paid job), evidence/cost 1-5 (5 = highest cost), packaging 1-5 (how cleanly it defines a tier), tier_fit (proposed, not approved).

**Status:** Proposal. No price or tier is approved. See `commercial/pricing-and-packaging.md` for the offer ladder.

## All (core)
- **F-01 Email/password sign-in** ? value 5, cost 1, packaging 2, status WORKING. Core access.
- **F-03 Invite-only access** ? value 5, cost 1, packaging 2, status WORKING. Core.
- **F-07 Workspaces 3+2** ? value 5, cost 1, packaging 2, status WORKING. Tenant model.
- **F-17 Search Now** ? value 5, cost 1, packaging 5, status WORKING. Core.
- **F-29 Items table** ? value 5, cost 1, packaging 5, status WORKING. Core.
- **F-36 Analysis workbench** ? value 5, cost 1, packaging 5, status WORKING. Differentiator.
- **F-40 Client share summary** ? value 5, cost 1, packaging 5, status WORKING. Differentiator.

## Starter
- **F-08 Workspace switcher** ? value 4, cost 1, packaging 2, status WORKING. Agency fit.
- **F-10 Workspace invites** ? value 4, cost 1, packaging 2, status WORKING. Team fit.
- **F-13 Source registry/picker** ? value 4, cost 1, packaging 2, status WORKING. Transparency.
- **F-14 Source health/connections** ? value 4, cost 1, packaging 2, status WORKING. Trust.
- **F-15 BYOK/session setup** ? value 4, cost 1, packaging 2, status WORKING. Conditional.
- **F-18 Job queue/progress** ? value 5, cost 1, packaging 2, status WORKING. Core.
- **F-19 YouTube search** ? value 4, cost 1, packaging 2, status WORKING. Core source.
- **F-20 Google News RSS** ? value 4, cost 1, packaging 2, status WORKING. Core source.
- **F-22 Google Trends TH** ? value 4, cost 1, packaging 2, status WORKING. Qualified.
- **F-28 Overview dashboard** ? value 4, cost 1, packaging 2, status WORKING. Orientation.
- **F-30 Item detail/edit** ? value 4, cost 1, packaging 2, status WORKING. Data quality.
- **F-31 Archive/trash/restore** ? value 4, cost 1, packaging 2, status WORKING. Safety.
- **F-33 Terms/tracked keywords** ? value 4, cost 1, packaging 2, status WORKING. Insight.
- **F-34 Ads view** ? value 4, cost 1, packaging 2, status WORKING. Display only.
- **F-35 CSV import/export** ? value 3, cost 1, packaging 2, status WORKING. Escape hatch.

## Team/Agency
- **F-09 Roles and permissions** ? value 5, cost 1, packaging 3, status WORKING. Agency fit.
- **F-11 Client share links** ? value 5, cost 1, packaging 4, status WORKING. Agency differentiator.
- **F-24 TikTok search** ? value 4, cost 4, packaging 3, status PARTIAL. Worker/session.
- **F-25 Facebook Ads Library** ? value 4, cost 4, packaging 3, status PARTIAL. Fragile; ToS risk.
- **F-26 TikTok Ads/Creative Center** ? value 4, cost 4, packaging 3, status PARTIAL. Fragile; no official API.
- **F-37 AI conclusion/SWOT** ? value 4, cost 3, packaging 3, status WORKING. Conditional; quota.
- **F-38 AI content drafts** ? value 4, cost 3, packaging 3, status WORKING. Conditional.
- **F-39 Content plan** ? value 4, cost 1, packaging 4, status WORKING. Workflow.

## All
- **F-02 Google sign-in** ? value 2, cost 1, packaging 2, status PARTIAL. Observed disabled.
- **F-04 Password reset** ? value 3, cost 1, packaging 2, status WORKING. Self-service.
- **F-05 Thai/English UI** ? value 4, cost 1, packaging 2, status WORKING. Table stakes.
- **F-06 Light/dark theme** ? value 2, cost 1, packaging 2, status WORKING. Table stakes.
- **F-12 Workspace lifecycle** ? value 3, cost 1, packaging 2, status WORKING. Admin.
- **F-16 Availability limits** ? value 3, cost 1, packaging 2, status WORKING. Trust.
- **F-21 Web search (Agent Reach)** ? value 3, cost 1, packaging 2, status WORKING. Conditional.
- **F-23 Wikipedia TH** ? value 3, cost 1, packaging 2, status WORKING. Qualified.
- **F-27 GDELT collector** ? value 2, cost 3, packaging 2, status BLOCKED. 429.
- **F-32 New-since/mark read** ? value 3, cost 1, packaging 2, status WORKING. Habit.
- **F-41 Settings hub** ? value 3, cost 1, packaging 2, status WORKING. Admin.
- **F-42 Usage/quota/limits** ? value 3, cost 1, packaging 2, status WORKING. Trust.
- **F-43 Device agent** ? value 2, cost 5, packaging 2, status DISABLED. Not sellable.
- **F-44 Variants/health** ? value 1, cost 1, packaging 2, status WORKING. Internal.

## Interpretation

- **Core (all tiers):** access, workspaces, Search Now, items, analysis, client share. These answer the core job and must not be gated.
- **Starter:** the single-brand workflow; source picker/health, job progress, inline sources, overview, edit, archive, terms, export.
- **Team/Agency:** collaboration and capacity: roles, client shares, worker ad sources, AI quota, content plan. Gate collaboration, not the evidence.
- **All:** utility, trust, and internal features; no commercial gate.

## What not to package

- Do not sell a scheduler, Instagram/LINE/Pantip, a public API, SSO, white-label, or 5 workspaces until they exist.
- Do not promise a higher AI cap than 20/day without a product change.
- Do not gate the evidence table or analysis behind a higher tier; that breaks the core promise.

## Value-to-price test

- Which three features would you pay for?
- Which would you drop first?
- What would make a tier feel unfair?
- What is the current workaround cost (hours ? rate + tools)?
