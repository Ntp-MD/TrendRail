# Executive Summary

**Prepared:** 2026-11-27 · **Status:** DRAFT — pending owner approval

## The product

TrendRail is a Thai-first, invite-only web console that turns a user-started collection of social, news, and ad signals into a reviewable analysis, a content plan, and a client-ready share link. It combines YouTube, Google News, TikTok, Facebook Ads, TikTok Ads, Google Trends Thailand, Wikipedia Thailand, and web search in one workspace. Teams can filter and annotate items, run an AI-assisted analysis, draft content, build a strategy/pillars/calendar plan, and share a read-only summary.

The product is at v0.8. Collection is manual; there is no scheduler. Source coverage is deliberately narrow and each source has different reliability. There is no billing, no public signup, and no product analytics.

## What is verified

- Working end-to-end flow: invite-only login → workspace → source selection → manual collection → job progress → item review → analysis → content plan → share/export.
- 8 Search Now sources: YouTube and Google News and web search and Google Trends and Wikipedia run inline; TikTok, Facebook Ads, and TikTok Ads run on a local Playwright worker and can fail without a session.
- Workspace isolation with owner/admin/editor/viewer roles, 7 delegable permissions, invites, 3 owned + 2 shared workspace caps, and read-only share links with 3/7/15/30-day expiry.
- AI assistance through Gemini with a rule-based fallback, capped at 20 calls per workspace per day.
- Thai/English UI, light/dark themes, exports, trash retention, and a mockup variant for demos.
- 398 Python tests, 685 Node tests, a passing production build, and a passing mockup audit at the time of this audit.

## What is not verified

- No customer interviews, testimonials, logos, usage data, retention, revenue, or willingness to pay.
- No public marketing site, pricing page, robots.txt, sitemap, llms.txt, analytics, or conversion tracking.
- No evidence that any source produces reliable volume or quality for Thai SMB categories over time.
- No security certification or independent penetration test.
- Meta Ad Library and Google Ads Transparency are not available as general commercial-ad APIs; TikTok Creative Center blocks unauthenticated API access. Ad-source coverage is the weakest part of the promise.

## Market and positioning

Thailand is a high-adoption, social-first market: 67.8 million internet users (94.7%) and 56.6 million social identities (79.1%) in October 2025 (DataReportal, Digital 2026: Thailand), with 3.3 million SMEs in 2025, 99.5% of enterprises (OSMEP via Bank of Thailand, Q4 2025). At the same time, the listening market is crowded at the top: Brand24 starts around US$199/month billed annually, Awario around US$29, Mention around US$599, and enterprise suites quote annually. Thai specialists (Wisesight/Zocial Eye, Mandala AI, PRPlus+, Iconic Research) sell Thai-language depth and service.

TrendRail should not fight the enterprise listening suites on coverage. Its credible position is a Thai SMB/agency workflow: a bounded, source-visible sample that becomes a content decision and a client-ready report. The defensible assets are the Thai-first workflow, the evidence trail, the content plan, the share link, and the workspace model — not "we monitor everything".

## Readiness

Marketing readiness scores 20 out of 85 (24%) on the rubric in [01-marketing-readiness.md](01-marketing-readiness.md). The shape is clear: the product workflow is ahead of the go-to-market system. Positioning is plausible but untested; ICP and customer evidence are thin; the public web presence is essentially the login page; pricing and analytics do not exist.

## Three highest-priority opportunities

1. **Publish a real public surface and a demo path.** Today `/` is the login screen; robots.txt, sitemap.xml, and llms.txt return 404 on the production domain. A Thai landing page plus the public mockup can create the first measurable acquisition and activation funnel without changing the app.
2. **Sell a paid pilot to 3-5 Thai SMBs or agencies and instrument it.** The product already has the workflow; it lacks proof. A paid pilot with a defined question, a baseline, and a weekly review produces the customer language, retention signal, and WTP data that every other marketing asset needs.
3. **Reposition from "social listening" to "trend-to-content console for Thai teams".** The current login copy promises "trends, content, ads and leads"; there is no leads feature. Replace the overclaim with a promise the product can prove: evidence → analysis → content plan → share, in Thai.

## Three highest-priority risks

1. **Source fragility and legal exposure.** Meta Ad Library returns 403 to unauthenticated requests; TikTok Creative Center's internal API returned "no permission"; Google Trends' keyword endpoint returned 429. Building a promise on these sources without paid providers or a worker will produce unreliable results and possible terms-of-service exposure.
2. **No proof of demand.** Invite-only, no pricing, no analytics, no customer evidence. A polished plan cannot substitute for five interviews and one paid pilot.
3. **Positioning confusion.** "Plan" in the product means content plan, not subscription plan. "Leads" appears in the hero but not in the product. "Social intelligence" invites comparison with enterprise suites that cover far more platforms. The copy must narrow the claim.

## Immediate recommendation

Run a 30-day foundation sprint: (1) fix the public surface and claims, (2) instrument the five activation events, (3) recruit and run five problem interviews, (4) convert two to a paid pilot at a proposed anchor price, and (5) publish one Thai evidence-led content asset per week. Do not buy ads until a landing page converts and the pilot retention signal is known.

## What the owner must decide

- The first ICP: SMB owner-operator, in-house marketing lead, or agency account team.
- Whether the first commercial offer is a self-serve subscription, a done-with-you pilot, or an agency white-label.
- Whether to invest in reliable ad-source data (paid provider or worker) or explicitly position ads as a sampled, best-effort view.
- Whether to publish a public marketing site and a public demo.
- The price anchor and the approval to test it with real buyers.

Full detail: [Marketing master plan](02-marketing-master-plan.md) and [Decision brief](03-decision-brief.md).
