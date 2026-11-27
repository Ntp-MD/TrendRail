# AS-IS Terms of Reference

**Audit type:** Read-only product and marketing reverse engineering
**Product:** TrendRail
**Date:** 2026-11-27
**Revision:** 530ebebd4d30d278a1e1cafdc12a4cd8ab38411c + uncommitted working tree
**Prepared for:** Owner, product, marketing, sales, and business decision-makers

## 1. Purpose

Create a single, evidence-based description of the product as it exists today, so that marketing, product, sales, and business decisions can be made without asking engineering to re-explain the system. The package covers product scope, features, rules, roles, workflows, limitations, gaps, diagrams, market context, positioning, content, SEO, growth, conversion, retention, commercial analysis, sales, launch, analytics, and a prioritized plan.

## 2. Scope

In scope:

- The Next.js application in `apps/web`, its routes, components, server actions, API routes, and libraries.
- The Python API, collector framework, workers, and device-agent runtime in `backend` and `apps/worker`.
- Supabase schema, migrations, RLS, functions, and storage as documented and implemented.
- The three deployment variants and the public login/mockup surfaces.
- Existing documentation, tests, and runtime evidence available on 2026-11-27.
- Public market and competitor information gathered on 2026-11-27.

Out of scope:

- Private customer data, production database contents, billing records, ad accounts, analytics accounts, and support inboxes (not available).
- Source-code changes, database changes, deployments, publishing, outreach, ad changes, and purchases.
- Legal advice, security certification, and financial audit.
- Any claim about actual customer demand, revenue, retention, or willingness to pay without evidence.

## 3. Stakeholders and decisions served

- **Owner/founder:** what the product is, what it can prove, what to fix before selling.
- **Product:** feature inventory, dependencies, gaps, and roadmap priorities.
- **Marketing:** positioning, ICP, claims, content, SEO, channels, launch.
- **Sales:** one-pager, battlecards, objections, demo, qualification.
- **Business/finance:** cost drivers, unit-economics model, pricing hypotheses, unknowns.

## 4. Evidence standard

Every material statement is labeled VERIFIED, INFERRED, HYPOTHESIS, RECOMMENDATION, or UNKNOWN. Technical findings cite repository paths and, where useful, symbols or line numbers. External findings cite a URL and observation date. Missing data is named. The evidence registry is at `verification/evidence-registry.csv`.

## 5. Constraints and assumptions

- The repository is the source of truth for implemented behavior; the deployed product may differ if the working tree is not deployed. The revision is dirty; this audit describes the working tree and notes deployed behavior separately where observed.
- The live production domain was observed read-only. No authenticated production workspace was inspected.
- No customer, billing, analytics, or CRM data was available.
- Market sizes are triangulated from public sources and labeled with confidence; they are not a forecast.
- The product is invite-only and has no price; commercial recommendations are proposals.
- Thai is used for stakeholder-facing prose; English is used for technical identifiers, paths, and standard terms, per the project instruction.

## 6. Deliverables and acceptance

Deliverables live in `docs/marketing-intelligence/` with a linked README and the canonical context at `.agents/product-marketing.md`. Acceptance requires: every discovered module and commercially relevant feature has a stable ID; behavior is traceable to evidence; required diagrams exist; every installed marketing skill has an applicability and execution status; applicable marketing dimensions have a report or documented blocker; recommendations have success criteria; 30/90/12-month roadmaps exist; unknowns and owner decisions are explicit; application source is unchanged.

## 7. Method

1. Install and verify the marketing skills; create the reusable orchestrator skill.
2. Inventory the repository, routes, data model, auth, jobs, AI, integrations, tests, and docs.
3. Build the feature catalog and evidence registry.
4. Create the shared product marketing context.
5. Create and validate diagrams.
6. Run the applicable marketing workstreams from the same evidence.
7. Consolidate into an AARRR plan and roadmaps.
8. Run an independent verification pass and record gaps.

## 8. Limitations of this audit

- It cannot verify private marketing activity, customer conversations, or production usage.
- It cannot verify live AI output quality without a production key and representative data.
- It cannot verify ad-source reliability at scale; only point-in-time live checks were performed.
- It cannot validate pricing or demand; those require interviews and a paid pilot.
- It describes a dirty working tree; a deployed revision may lag.

## 9. Sign-off

This is a DRAFT until the owner reviews the decision brief and confirms or corrects the ICP, offer, claims, price direction, and public-surface plan.
