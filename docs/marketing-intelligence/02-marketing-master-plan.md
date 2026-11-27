# TrendRail — Marketing Master Plan v1

**Prepared:** 2026-11-27
**For:** Owner/leadership
**Status:** DRAFT — PENDING STAKEHOLDER APPROVAL
**Basis:** Read-only audit of revision 530ebeb + working tree; public market data observed 2026-11-27.

---

## 1. Executive summary

**What this plan optimizes for:** proving that a small Thai marketing team or agency will pay for a monthly evidence-to-content workflow, before spending on scale.

TrendRail has built the hard part: a working path from a user-started collection to an analysis, a content plan, and a client-ready share link, with workspaces, roles, AI assistance, and Thai-first copy. It has not built the commercial surface: no public landing page, no pricing, no billing, no analytics, and no customer proof. The plan therefore prioritizes learning and proof over reach.

### Three big bets (ranked by leverage)

**Bet 1 — Sell a paid pilot to agencies before building self-serve.**
Agencies already do the multi-client research-to-share job, and the product's workspaces, roles, and share links fit them. A 30-day paid pilot at a proposed ฿4,900 produces the customer language, retention signal, and willingness-to-pay evidence that no amount of feature work can replace. Evidence: F-07/F-09/F-11/F-40; ICP-1. Confidence: medium. Validation: 3 pilots sold, 2 complete a second cycle.

**Bet 2 — Publish a truthful public surface and demo.**
Today `/` is the login screen; robots.txt, sitemap.xml, and llms.txt are 404. A landing page with the existing mockup, a clear promise, and an access request creates the first measurable funnel. The page must remove "leads" and qualify ads. Evidence: live check 2026-11-27; F-01/F-40; SEO audit. Confidence: high on the gap, medium on conversion. Validation: 20 demo clicks and 5 access requests in 30 days.

**Bet 3 — Instrument the five activation steps and one retention event.**
Without analytics, every decision is a guess. Instrument landing → demo → access request → invite → first collection → first analysis → first share → second collection. Keep it privacy-first and PDPA-aware. Evidence: analytics audit; no GA4/PostHog. Confidence: high. Validation: a baseline dashboard for 10 pilot users.

### What 12 months looks like, plausibly

- 20-40 paying workspaces (agencies first), ฿990-2,990 blended ARPU, 2-3 pilots converted per quarter.
- A public site with 10-20 indexable pages, 5+ AI citations, and a repeatable demo.
- A measured second-month retention rate for the pilot cohort.
- A decision on billing and on reliable ad-source investment, based on evidence.
- This is a planning range, not a forecast.

### 90-day priorities

1. Approve the ICP, pilot offer, claims cleanup, and public-surface plan.
2. Publish the landing page, demo link, access form, robots/sitemap/llms.
3. Run 15 agency conversations, 5 demos, 3 paid pilots.
4. Instrument the activation events and a manual pipeline sheet.
5. Publish 4 cornerstone content pieces and 1 template.
6. Review pilot retention at day 30 and decide the first tier.

---

## 2. Strategic frame

### What TrendRail is, in one sentence

A Thai-first trend-to-content workspace that turns a source-visible sample of social, news, and ad signals into an analysis, a content plan, and a client-ready share link.

### The category we are claiming

**Thai trend-to-content workspace for small teams and agencies.** Not "social listening" as the primary category, because that invites comparison with Brand24/Wisesight on coverage and always-on monitoring, where TrendRail is weaker. The category is the handoff between research and content, which the product owns.

### Who we are for (ICP, distilled)

- Thai agencies/freelancers (2-20 people) managing 3-15 SMB clients.
- In-house marketing leads at 10-50 person consumer brands.
- Owner-operators later, with a simpler product.
- Not for: enterprise PR/crisis teams, Instagram/LINE/Pantip-only brands, buyers needing guaranteed ad-spend estimates.

### Business model logic

Current: invite-only, no price, no billing. Proposed: a paid pilot, then a ฿990/2,990/4,990 tier ladder. The economic thesis is that the monthly research-to-share cycle saves hours and improves client output; this is unproven. The compounding channel thesis is content + agency partnerships, not paid ads.

### Brand voice non-negotiables

- Calm, evidence-led, Thai-first, practical, transparent about limits.
- Never "real-time", "all platforms", "leads", or "guaranteed".
- Every claim has a source or a qualifier.

---

## 3. Current state

### Team and budget

UNKNOWN. The repository shows an engineering-led product; no marketing hire, budget, CRM, or analytics is visible. The plan assumes a founder-led marketing motion plus a Thai content/design freelancer. The owner must confirm.

### Phase

Pre-revenue, pre-scale. The product is at v0.8, invite-only, with no paid plan. The marketing readiness score is 20/85 (24%), scored from materials, not customer evidence. The shape: strong product workflow and engineering discipline; weak public surface, proof, pricing, and measurement.

### What is already done

- A working product with a coherent workflow and a safe mockup.
- A strong permission/workspace model.
- Thai-first sources and copy.
- Extensive engineering documentation and tests.
- Three deployment variants with a retired-live safety path.

### What is in flight

- CSS architecture/UI polish in the working tree.
- Source reliability work (Google Trends/Wikipedia/web search added recently).
- Analysis/workbench polish and AI outputs.
- No marketing work is in flight.

### What is stuck

- No public surface (login-first `/`).
- No pricing/billing.
- No analytics.
- Fragile ad sources.
- Unsupported "leads" claim.

### Audit snapshot

- Product clarity 4/5, positioning 2/5, ICP 1/5, customer research 0/5, competitive intel 2/5, proof 3/5, public web 1/5, SEO 0/5, content 1/5, acquisition 0/5, conversion 1/5, onboarding 2/5, retention 0/5, pricing 0/5, sales 2/5, analytics 0/5, launch 1/5.
- Total 20/85. The shape is the plan: build the go-to-market system around a product that is already usable.

---

## 4. Acquisition

### Current state

None evidenced. The only public surface is the login page. No ads, newsletter, social accounts, directories, partnerships, or outbound. The mockup exists but is not linked from a public page.

### The plan

**Move A — Founder-led agency conversations (priority P0, effort M, owner founder, confidence M).**
Build a list of 50 Thai agencies; send specific, evidence-based messages; run 15 conversations. Expected outcome: 5 demos, 2-3 pilots. Evidence: ICP-1, workspace/share fit. Validation: pipeline sheet; demo-to-pilot rate. Dependencies: pilot offer, one-pager, demo script.

**Move B — Public landing + demo + access request (P0, effort M, owner founder/designer, confidence M).**
Publish a Thai landing page with a clear promise, the mockup demo, and a 5-field access form. Expected outcome: 20 demo clicks, 5 requests in 30 days. Evidence: live 404s, login-first `/`, mockup ready. Validation: analytics/form. Dependencies: routing decision, claims approval, privacy notice.

**Move C — Content/SEO foundation (P1, effort H, owner freelancer + founder, confidence M).**
Publish 4 cornerstone pieces in 90 days (10-12 over 12 months): Thai trend teardown, competitor ad teardown, content plan template, agency workflow. Expected outcome: compounding search/AI assets; meaningful traffic after 90 days. Evidence: no content today, high-intent questions. Validation: Search Console, demo clicks. Dependencies: site architecture, schema, sitemap.

**Move D — Thai community participation (P1, effort L, owner founder, confidence M).**
Answer questions in 2-3 Thai marketing/agency communities; share templates. Expected outcome: 3-5 conversations. Evidence: buyer gathering places. Validation: source in the access form/pipeline. Dependencies: templates, disclosure rules.

**Move E — Agency partner pilot (P2, effort M, owner founder, confidence L).**
Co-deliver one pilot with a small agency; referral fee later. Expected outcome: one partner-sourced pilot. Evidence: agency fit. Validation: partner agreement and pipeline.

**Skipped for now:** paid ads (no landing/funnel), cold email at scale (no domain/CRM), Product Hunt/global launch (Thai-first, invite-only), directory blast (no site).

### 90-day acquisition moves

- Weeks 1-2: claims cleanup, landing copy, access form, pipeline sheet, list of 50 agencies.
- Weeks 3-4: landing live, demo link, first 5 agency conversations, first 2 content pieces.
- Weeks 5-8: 10 more conversations, 3-5 demos, 2 pilots, weekly content.
- Weeks 9-12: 1 partner conversation, review channel results, double down on the best source.

### 12-month acquisition outlook

- Q1: 5 demos, 2-3 pilots, 4-6 content pieces.
- Q2: 10 demos, 4-6 pilots, 8-12 content pieces, 1 partner.
- Q3: repeatable demo, 30-50 qualified conversations, first AI citations.
- Q4: decide paid channel based on measured CAC and landing conversion.

### Skills + tools

Skills: `seo-audit`, `ai-seo`, `content-strategy`, `social`, `competitors`, `cold-email` (later), `prospecting` (later), `ads` (later). Tools: Search Console, Plausible/Umami, a simple form, a pipeline sheet. No CRM until 20 opportunities.

---

## 5. Activation

### Current state

Get-started checklist, empty states, mockup, Search Now. No activation event, no email, no time-to-value measurement. The login-first surface means a prospect must already be invited.

### The plan

**Move A — Define and instrument activation (P0, effort M, owner founder/engineer, confidence H).**
Activation = first completed collection within 7 days; quality bar = first analysis saved; wow = first share viewed. Instrument landing/demo/access/invite/collection/analysis/share. Expected outcome: a baseline funnel for 10 users. Evidence: no analytics. Validation: dashboard/sheet. Dependencies: privacy notice, analytics choice.

**Move B — Guided first collection (P1, effort M, owner product/engineer, confidence M).**
A 3-step first-run: pick a question, confirm 2 sources + 7 days, see the first item. Expected outcome: higher first-collection rate. Evidence: source concepts are the main cognitive load. Validation: A/B or before/after with 20 users. Dependencies: product change approval.

**Move C — Access request + invite handoff (P0, effort L, owner founder, confidence H).**
A form and a 24-hour follow-up; a one-page "what happens next". Expected outcome: more qualified invites. Evidence: no form today. Validation: request → invite → acceptance.

**Move D — Share-first nudge (P1, effort L, owner founder, confidence M).**
After the first analysis, prompt a 7-day share. Expected outcome: more first shares. Evidence: share is the wow moment and the agency value. Validation: analysis → share rate.

### 90-day activation metrics

- Invite acceptance, first collection within 7 days, first analysis within 7 days, first share within 30 days. All UNKNOWN today.

---

## 6. Retention

### Current state

No lifecycle, no reminders, no scheduler. NEW badges and saved profiles help, but there is no reason to return except the user's own habit. No churn data.

### The plan

**Move A — Own the monthly ritual (P0, effort L, owner founder, confidence M).**
Define the monthly cycle (collect → review → analyze → plan → share) and review it with every pilot. Expected outcome: a second monthly cycle for 2+ pilots. Evidence: manual product. Validation: second-collection rate.

**Move B — Manual lifecycle for the pilot (P1, effort L, owner founder, confidence M).**
A welcome, a first-run nudge, a share nudge, a monthly reminder, and a churn interview. Send from the founder's email; no automation. Expected outcome: higher second-run rate. Evidence: lifecycle gaps. Validation: cohort sheet.

**Move C — "Run again" shortcut and profile reuse (P2, effort M, owner product, confidence M).**
Reduce setup for the next month. Expected outcome: faster repeat run. Evidence: saved profiles exist. Validation: repeat-collection time.

**Move D — Do not build a scheduler yet (decision).**
A scheduler changes the product promise and cost; only build it if pilot users ask for monitoring, not just a reminder.

### 90-day retention metrics

- Second collection within 30-45 days.
- Share view rate.
- 2+ active members in agency workspaces.
- Exit reasons for non-return.

---

## 7. Referral

### Current state

No program. Two natural surfaces: the client share and agency word-of-mouth.

### The plan

**Move A — Share-footer attribution (P1, effort L, owner product, confidence M).**
A tasteful "made with TrendRail" line and a demo link on the share page. Expected outcome: passive referrals. Evidence: share pages are client-facing. Validation: UTM visits from shares. Guardrail: no data exposure.

**Move B — Ask for one introduction (P1, effort L, owner founder, confidence M).**
After a successful share, ask 3 pilot users for one agency/brand introduction. Expected outcome: 1-2 warm leads. Validation: intros → conversations.

**Move C — One agency partner (P2, effort M, owner founder, confidence L).**
A co-delivered pilot or a referral fee. Expected outcome: one partner-sourced pilot. Validation: signed partner and pipeline.

**Do not:** build a referral dashboard, pay cash for signups, or turn the client share into a billboard.

---

## 8. Revenue

### Current state

No price, billing, trial, checkout, invoice, or entitlement. The product is free for invited users. "Plan" in the UI means content plan.

### The plan

**Move A — Paid pilot at ฿4,900/30 days (P0, effort L, owner founder, confidence M).**
One brand/client, kickoff, one worked analysis, one review; credited to the first month. Expected outcome: 3 pilots, WTP evidence. Evidence: agency fit, no billing needed. Validation: pilot acceptance and continuation.

**Move B — WTP research (P0, effort M, owner founder, confidence H).**
Van Westendorp + workaround cost; test ฿990/2,990/4,990. Expected outcome: a defensible price band. Validation: 10 interviews.

**Move C — First tier decision (P1, after pilots, confidence M).**
Start with one tier, not three. Gate collaboration/share capacity, not the core evidence. Do not promise 5 workspaces while the cap is 3.

**Move D — Billing later (P2, after 2-3 paid pilots).**
Choose a provider, build plan/entitlement/webhook/invoice/cancel, add Thai tax/payment methods. Do not build before the pilot.

### Unit economics

Unknown: ARPU, CAC, churn, gross margin, support cost. The model in `commercial/unit-economics.md` shows arithmetic scenarios; none is a forecast. Do not scale paid acquisition until measured payback <6 months and LTV/CAC >3.

---

## 9. 90-day roadmap

### Weeks 1-2 — Unblock
- Approve ICP, offer, claims, public-surface plan (owner).
- Remove "leads", qualify ads, fix the login copy (owner).
- Build the pipeline sheet and the 50-agency list (founder).
- Draft the landing page and access form (freelancer).
- Choose analytics (founder/engineer).

### Weeks 3-4 — Foundation
- Publish landing, demo link, access form, robots/sitemap/llms (engineer/freelancer).
- Instrument landing/demo/access + invite/collection (engineer).
- Start 5 agency conversations; 2 content pieces (founder/freelancer).
- Draft pilot agreement and one-pager (owner).

### Weeks 5-8 — Velocity
- 10 more conversations, 3-5 demos, 2-3 pilots (founder).
- Weekly content; 1 template (freelancer).
- First pilot kickoff and worked analysis (founder).
- Review activation data; fix the top friction (product).

### Weeks 9-12 — Compound
- Pilot reviews; second-cycle check (founder).
- 1 partner conversation; 4 more content pieces (founder/freelancer).
- Decide the first tier and whether to build billing (owner).
- Publish a case note if a pilot permits (owner/founder).

**Owners:** founder (strategy, sales, pilots), Thai freelancer (content/design), engineer (landing/instrumentation), owner (decisions, price, claims).

---

## 10. 12-month outlook

### Q1 (months 1-3)
- Public landing, demo, access form, analytics baseline.
- 3 paid pilots; 4-6 cornerstone pieces; 1 partner conversation.
- No paid ads.
- KPI targets: 20 demo clicks, 5 access requests, 3 pilots, 2 second-cycle checks.

### Q2 (months 4-6)
- 8-12 content pieces; 10 demos; 4-6 pilots; first case note.
- Decide first tier and billing build; improve onboarding.
- KPI targets: 10 activated workspaces, 50% second-run rate for activated pilots, 1 partner.

### Q3 (months 7-9)
- Billing for one tier; public beta/waitlist; 20-40 workspaces.
- First AI citations and organic demo clicks.
- KPI targets: 20 paying workspaces, gross margin baseline, CAC baseline.

### Q4 (months 10-12)
- Decide a second tier or a source investment (ads reliability).
- Evaluate paid acquisition only if landing conversion and payback are known.
- KPI targets: 20-40 paying workspaces, 2-3 pilots/quarter, a documented retention curve.

**Growth pattern:** linear net adds with step functions at the landing launch, the first case note, and billing. Not exponential. Budget method: goal-based pilot revenue first, then revenue-based 5-40% of ARR.

---

## 11. Marketing operations stack

- **Strategy/positioning:** product-marketing, customer-research, competitor-profiling, marketing-council.
- **Content:** content-strategy, copywriting, copy-editing, social, seo-audit, ai-seo, schema, site-architecture.
- **Acquisition:** marketing-ideas, cold-email (later), prospecting (later), ads (later), ad-creative (later).
- **Activation/retention:** onboarding, signup, cro, emails (manual), churn-prevention, referrals.
- **Revenue:** pricing, offers, paywalls, sales-enablement, revops.
- **Analytics:** analytics, attribution, conversion-tracking, ab-testing.
- **Tools:** Search Console, Plausible/Umami, a form, a pipeline sheet, a Thai content/design freelancer. No CRM, no ESP, no ad pixels yet.

The ops thesis: a founder + a freelancer + this skill library can run the first 90 days without a marketing hire. The constraint is founder time, not tooling.

---

## 12. Tactical idea bank (selected)

**Now:** landing/demo, access form, agency outreach, community answers, content plan template, share-footer, pilot offer, claims cleanup.
**Q2:** SEO cluster, partner pilot, webinar/workshop, case note, onboarding checklist, referral credit.
**Q3+:** billing, tiers, directories, paid social test, AI citation program.
**Skip:** Product Hunt global, cold email at scale, daily posting, enterprise sales, influencer campaigns, conference booths, buying backlinks.

A full backlog is in `roadmap/prioritized-backlog.md` and `data/marketing-backlog.csv`.

---

## 13. Measurement, RACI, open decisions

### North star (proposed)

**Monthly active workspaces that complete the cycle** (a collection + an analysis + a share in the month). It captures the job, not vanity.

### Leading indicators

- Acquisition: demo clicks, access requests, qualified conversations.
- Activation: first collection, first analysis, first share.
- Retention: second collection, share view rate.
- Referral: share-footer visits, introductions.
- Revenue: pilots, conversion, ARPU.

### RACI (summary)

- Strategy/positioning: founder accountable; owner consulted.
- Landing/content: freelancer responsible; founder accountable.
- Instrumentation: engineer responsible; founder accountable.
- Pilots: founder responsible; owner accountable.
- Pricing/billing: owner accountable; founder consulted.
- Claims/legal: owner accountable.

### Open decisions

1. First ICP: agency vs in-house.
2. First offer: paid pilot vs subscription.
3. Ad-source investment: best-effort vs paid provider vs worker.
4. Public site: Option A (same domain) vs B (subdomain).
5. Claims cleanup: remove "leads"; qualify ads.
6. Price anchor and pilot fee.
7. Analytics consent and vendor.
8. First 90-day channel focus.

### Risks

- Source fragility, platform terms, trust damage.
- No proof of demand; pilot may fail.
- Founder bandwidth; no marketing owner.
- Claims/compliance mistakes.
- Building billing or features before validation.

### What the owner must approve

The ICP, the pilot offer and price, the claims cleanup, the public-surface plan, and the analytics choice. Until then, this plan remains a DRAFT and the dependent work is blocked.

---

## Appendix

- Product: `product/modular-feature-catalog.md`, `product/business-rules.md`.
- Market: `market/customer-segmentation.md`, `market/competitor-analysis.md`, `market/market-sizing.md`.
- Commercial: `commercial/pricing-and-packaging.md`, `commercial/unit-economics.md`.
- Analytics: `analytics/kpi-dictionary.md`, `analytics/event-taxonomy.md`.
- Roadmaps: `roadmap/30-day-action-plan.md`, `roadmap/90-day-roadmap.md`, `roadmap/12-month-strategy.md`.
- Decisions: `03-decision-brief.md`.
