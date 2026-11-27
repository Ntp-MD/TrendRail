# Implementation Gaps

**Purpose:** Name the gaps between the product as built and the product the marketing story needs. Priority reflects commercial impact and evidence, not engineering effort.

## P0 — Blocks a credible paid pilot

1. **No public acquisition or access-request path.** `/` is the login screen; there is no landing page, demo CTA, waitlist, or contact form. Evidence: `next.config.ts` rewrite `/` → `/live`; live check 2026-11-27. Impact: cannot measure or scale acquisition.
2. **No pricing or billing.** No price, plan, trial, checkout, invoice, or entitlement. Evidence: `lib/workspaces/limits.ts` says "v1, no paid plan"; no Stripe/Paddle code. Impact: cannot charge or test WTP.
3. **No product analytics.** Only operational request/job logs. Evidence: no GA4/PostHog/pixel; `lib/log-event.ts` is structured logging. Impact: activation, retention, and funnel are unknown.
4. **Unsupported claims.** "Leads" appears in the login hero with no leads feature; "real-time" and "all platforms" would be false. Evidence: `app/login/page.tsx:76`, `lib/i18n.ts:337`. Impact: trust and legal risk.
5. **Ad-source fragility.** Meta Ad Library 403 anonymous; TikTok Creative Center API "no permission"; Google Trends keyword endpoint 429. Evidence: live checks 2026-11-27. Impact: a core promise can fail in a demo.

## P1 — Blocks repeatable growth

6. **No onboarding measurement or lifecycle.** Get-started exists, but there is no activation event, email, or re-engagement. Impact: users may never reach first value.
7. **No public demo narrative.** The mockup exists but is not linked from a landing page or packaged as a guided demo. Impact: sales cycles rely on the founder.
8. **No case study or proof asset.** No customer outcome, quote, or before/after. Impact: cannot support a price or objection handling.
9. **No search console/sitemap/robots/llms.txt.** All three returned 404 on the production domain. Impact: no organic discovery or AI citation path.
10. **No share-link analytics.** View count exists, but no conversion or engagement detail. Impact: cannot prove the client-share value.

## P2 — Blocks scale and enterprise

11. **No scheduler or alerts.** Manual-only is a deliberate limit, but it caps retention and "monitoring" use cases.
12. **No Instagram/LINE/Pantip/X coverage.** Limits the addressable categories and the "social listening" comparison.
13. **No sentiment/share-of-voice.** The category's table stakes for larger buyers.
14. **No SSO/audit export/certification.** Blocks larger agencies and regulated clients.
15. **No public API/webhooks.** Blocks integration-led growth.
16. **No client collaboration.** Share is read-only; agencies may want comments/approvals.
17. **Device agent disabled.** The runtime exists but is not sellable in prod.
18. **No Thai NLP evaluation.** AI and term extraction quality are not benchmarked; Thai nuance is a claimed differentiator without evidence.

## Cross-cutting gaps

- **Documentation-to-marketing gap:** the repo documents limits well, but the public surface does not.
- **Permission-to-packaging gap:** roles are strong but not mapped to a paid tier.
- **Source-to-claim gap:** the source registry is honest; the hero copy is not.
- **Evidence-to-sales gap:** the analysis workbench produces evidence, but there is no sales one-pager or demo script (this package adds drafts).

## What not to build yet

- A scheduler before retention is measured.
- Five new platforms before the current sources are reliable.
- A billing system before a paid pilot is sold.
- A public API before a customer asks.
- An autonomous agent before the manual workflow is proven.

These are recommendations; the owner decides. See `03-decision-brief.md`.
