# Marketing Readiness

**Scored:** 2026-11-27 · **Method:** scored from repository materials and live public surfaces, not from customer or performance data. The score measures marketing readiness, not product quality.

## Rubric

Each dimension is scored 0-5. The rubric is applied consistently:

- 0 — absent: no artifact, no evidence, or the capability does not exist.
- 1 — implicit: exists only as an idea, a line of copy, or an undocumented practice.
- 2 — drafted: some artifact exists but is untested, incomplete, or contradicted.
- 3 — usable: documented and usable, with known gaps.
- 4 — validated: used in practice with evidence, but not yet optimized.
- 5 — compounding: measured, repeatable, and improving with a feedback loop.

Missing data is not automatically zero. A zero means the capability is absent from the repository or public surface, not that the team failed to do it privately. Where private work may exist, the note says so.

Total denominator: 17 dimensions × 5 = 85.

## Scores

1. **Product clarity and scope — 4/5.** The repository documents the product, routes, data model, permissions, variants, and limits with unusual precision. Verified in `README.md`, `docs/architecture.md`, `docs/db.md`, and the feature catalog. The gap is customer-facing clarity, not internal clarity.
2. **Positioning and category — 2/5.** The tagline "Every signal. One rail." and the Thai subcopy exist, but the category is ambiguous between social listening, trend research, and content planning. The word "leads" appears in the hero with no leads feature. No positioning test or customer language exists.
3. **ICP and segmentation — 1/5.** The product implies Thai SMBs and agencies, but there is no documented ICP, no segment list, and no qualification criteria. The segmentation in this package is a hypothesis.
4. **Customer research — 0/5.** No interviews, surveys, support transcripts, win/loss notes, or verbatim customer language exist in the repository. Do not treat the personas in this package as evidence.
5. **Competitive intelligence — 2/5.** The source registry names alternatives and the market is observable, but there is no dated competitor profile, pricing comparison, or win/loss analysis before this package.
6. **Proof and trust — 3/5.** 398 Python tests, 685 Node tests, a passing build, a passing mockup audit, RLS, workspace isolation, and detailed operational docs are real assets. Customer proof, security certification, and outcome evidence are absent.
7. **Public web presence — 1/5.** The production domain serves a login screen. There is no public product page, pricing page, about page, or blog. `robots.txt`, `sitemap.xml`, and `llms.txt` all return 404 (observed 2026-11-27).
8. **SEO and AI search — 0/5.** There is no indexable marketing content, no sitemap, no robots policy, no structured data for a product, and no AI-search readiness. The login page has basic metadata and an OG image, but it is not a discoverable acquisition surface.
9. **Content and brand system — 1/5.** A recognizable voice exists in the Thai UI copy and the English tagline. There is no editorial calendar, no content engine, no case study, and no claim registry before this package.
10. **Acquisition channels — 0/5.** No active channel is evidenced in the repository: no ads, no newsletter, no social accounts, no partnerships, no directory listings, no outbound. The product is invite-only.
11. **Conversion and signup — 1/5.** Access is invite-only; there is no public signup, trial, checkout, or pricing. The login page explains how to ask for an invite, but there is no form, no waitlist, and no conversion measurement.
12. **Onboarding and activation — 2/5.** The dashboard has a get-started checklist, empty states, a mockup, and a clear Search Now path. No activation event, funnel, or time-to-first-value measurement exists.
13. **Retention and lifecycle — 0/5.** No email, SMS, in-app lifecycle, churn survey, win-back, or referral program exists. The product has no scheduler by design, which raises the importance of deliberate re-engagement.
14. **Pricing and packaging — 0/5.** No price, plan, trial, checkout, invoice, or entitlement system exists. The code comment says "v1, no paid plan". Pricing in this package is a proposal.
15. **Sales readiness — 2/5.** Share links, exports, workspace roles, and the demo/mockup are useful sales assets. There is no one-pager, battlecard, demo script, case study, or CRM before this package.
16. **Analytics and measurement — 0/5.** No GA4, GTM, PostHog, Mixpanel, pixel, or product event exists. The only logging is structured request/job logging (`lib/log-event.ts`, proxy request logs), which is operational, not marketing analytics.
17. **Launch and distribution — 1/5.** Three Vercel deployments, a mockup variant, and CI exist. There is no launch plan, PR, directory submission, partner motion, or post-launch measurement.

**Total: 20 / 85 (24%).**

## What the shape says

The product and engineering system is the strongest part of the business. The marketing system is the weakest. This is not a "make more content" problem; it is a "create the first measurable loop" problem: a public surface, a way to request access, a defined activation event, and a feedback channel.

The score is deliberately harsh on zero dimensions. A private founder-led sales motion may exist outside the repository. If it does, the score should be updated with evidence, not assumed.

## What would move the score fastest

- Public landing page with a demo link and an access request: moves public web, SEO, conversion, and acquisition together.
- Five problem interviews and one paid pilot: moves ICP, customer research, positioning, proof, pricing, and retention evidence.
- Five activation events instrumented: moves onboarding, analytics, conversion, and retention measurement.
- A claims cleanup and a category decision: moves positioning and content.
- A dated competitor and pricing comparison: moves competitive intelligence and sales readiness.

## Unknown dimensions

- Actual demand, willingness to pay, and price sensitivity: UNKNOWN.
- Actual activation, retention, and referral rates: UNKNOWN.
- Actual source quality and failure rates in customer use: UNKNOWN.
- Actual cost to serve and gross margin: UNKNOWN without billing and usage records.
- Brand awareness and search demand: UNKNOWN without external tools or customer interviews.

No score in this document should be presented as a customer-validated assessment.
