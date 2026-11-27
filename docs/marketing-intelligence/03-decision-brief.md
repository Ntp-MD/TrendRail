# Decision Brief

**For:** TrendRail owner · **Prepared:** 2026-11-27 · **Status:** DRAFT

These are the decisions that block a credible go-to-market. Each has a recommendation, but the owner must choose. Marketing work that depends on a decision is marked in the master plan.

## 1. Who is the first ICP?

**Options:** (a) owner-operator of a Thai consumer SMB, (b) in-house marketing lead at a 10-50 person brand, (c) agency account/strategy lead serving several brands, (d) all three at once.

**Recommendation:** (c) agency account/strategy lead first. The workspace, roles, share links, and multi-client workflow already fit an agency; an agency also brings several brands per sale and can tolerate a manual research workflow. The owner-operator is the larger long-term market but needs a simpler, cheaper product.

**Why it matters:** It changes the landing page, price, onboarding, and proof. "All three" is not a segment.

**Blocked until decided:** positioning, pricing, landing page copy, sales one-pager, content calendar, pilot recruitment.

## 2. What is the first commercial offer?

**Options:** (a) self-serve monthly subscription, (b) paid pilot / done-with-you engagement, (c) agency white-label, (d) free beta with no payment.

**Recommendation:** (b) a 30-day paid pilot at a fixed fee, including a kickoff, one worked analysis, and a review. It produces evidence for retention and WTP while avoiding a premature billing build.

**Why it matters:** A self-serve subscription requires billing, trials, entitlements, and onboarding automation that do not exist. A pilot can be sold now and instrumented manually.

**Blocked until decided:** pricing, checkout, trial, revenue model, unit economics assumptions.

## 3. Do we invest in reliable ad-source data?

**Options:** (a) keep ads as a best-effort sampled view, (b) add a paid third-party ad-library provider, (c) run a worker with browser sessions and proxies, (d) remove ads from the core promise.

**Recommendation:** (a) for the first pilot, with explicit copy that ad coverage is sampled and session-dependent; (b) only after a customer pays for ad evidence. The live checks show Meta Ad Library returns 403 without a session, TikTok Creative Center's API returns "no permission", and Google Trends' keyword endpoint returns 429 without a cookie.

**Why it matters:** The current promise "FB Ads and TikTok Ads in one console" is fragile. A pilot that fails on ads damages trust in every other source.

**Blocked until decided:** claims, source page copy, sales demo, cost model.

## 4. Do we publish a public marketing site and demo?

**Options:** (a) keep invite-only and sell by referral, (b) publish a Thai landing page plus the public mockup, (c) build a full marketing site with blog, pricing, and SEO now.

**Recommendation:** (b) immediately. The mockup already exists and runs without login. A single landing page with a clear promise, a demo link, and an access request creates the first measurable funnel without a large build.

**Why it matters:** The current production `/` is the login screen; robots.txt, sitemap.xml, and llms.txt are missing. There is no acquisition surface.

**Blocked until decided:** SEO, content, ads, launch, analytics plan.

## 5. What claims are allowed?

**Options:** (a) keep the current "trends, content, ads and leads" copy, (b) remove "leads" and qualify ads, (c) rewrite around evidence-to-content.

**Recommendation:** (c). Remove "leads" until a leads feature exists. Replace "real-time" and "all platforms" with "bounded, source-visible collection". Keep "Thai-first" and "one console".

**Why it matters:** Unsupported claims create refund, trust, and legal risk. The product is strong enough to sell on what it actually does.

**Blocked until decided:** homepage, ads, sales deck, PR.

## 6. What is the price anchor?

**Options:** (a) ฿590/month, (b) ฿990/month, (c) ฿1,990/month, (d) custom pilot fee, (e) wait for research.

**Recommendation:** test a ฿990/month anchor for a solo/agency starter and a ฿2,990/month team tier in interviews, with a 30-day pilot fee credited to the first month. This is a hypothesis anchored below Brand24 Individual (~US$199 ≈ ฿7,000) and above Awario (~US$29 ≈ ฿1,000), not a validated price.

**Why it matters:** The product has no billing. The first price should be tested, not enshrined.

**Blocked until decided:** pricing page, packaging, unit economics, sales quotes.

## 7. What is the first activation event?

**Options:** (a) account created, (b) first collection completed, (c) first analysis saved, (d) first share link viewed by a client.

**Recommendation:** (b) first collection completed, with (c) as the quality bar and (d) as the wow moment. Instrument all three.

**Why it matters:** Without an activation definition, onboarding and retention cannot be measured.

**Blocked until decided:** analytics taxonomy, onboarding, KPI dictionary.

## 8. Which channels are in scope for the first 90 days?

**Options:** founder-led LinkedIn/Facebook communities, SEO/content, agency partnerships, paid social, directories, cold outbound.

**Recommendation:** founder-led content in Thai marketing/agency communities plus one partnership motion with a small agency; content for search starts in parallel but will not pay off inside 90 days. No paid ads until landing conversion is measured.

**Why it matters:** The team is small and the budget is unknown. Spreading across six channels guarantees none gets enough reps.

**Blocked until decided:** channel plan, budget, content calendar.

## 9. Who owns marketing?

**Options:** founder, a freelance marketer, an agency, or a first marketing hire.

**Recommendation:** founder owns strategy and customer conversations; a Thai content/design freelancer executes the landing page and content. Do not hire a senior marketer before the first paid pilot.

**Why it matters:** Every plan needs an owner. The repository shows an engineering-led product with no marketing surface.

**Blocked until decided:** RACI, budget, 90-day plan owners.

## 10. What data will be collected, and with what consent?

**Options:** (a) no analytics, (b) privacy-first product analytics with consent, (c) full marketing stack with pixels.

**Recommendation:** (b). Add a minimal, documented event set (landing view, demo view, access request, login, collection started/completed, analysis saved, share viewed) with a clear consent notice. No ad pixels until ads exist.

**Why it matters:** Thailand's PDPA applies. The product currently uses only essential cookies, which is a trust asset; do not lose it by adding tracking without a policy.

**Blocked until decided:** analytics implementation, privacy copy, dashboard.

## Decision log

Record the owner's choice, date, and rationale here before executing the dependent work.

- 2026-11-27 — No decisions recorded yet. All recommendations are DRAFT.
