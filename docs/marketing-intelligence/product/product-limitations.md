# Product Limitations

These are current, verified limitations. They are not roadmap promises. Marketing must not claim past them.

## Coverage

- No Instagram, LINE, Pantip, X/Twitter, Reddit, LinkedIn, or forum collection.
- Google Trends is Thailand daily trending RSS only, not arbitrary keyword interest over time.
- Wikipedia is Thai top pageviews with a 1-2 day lag.
- Web search depends on the Agent Reach/Exa function and its key.
- Ads are collected only through worker/session-based Playwright sources; Meta Ad Library returned 403 anonymously and TikTok Creative Center's internal API returned "no permission" on 2026-11-27.
- No ad-spend, reach, or conversion estimates for competitor ads.
- No sentiment analysis, influencer discovery, or share-of-voice metric.

## Freshness and cadence

- Collection is manual; there is no scheduler, alert, digest, or always-on monitoring.
- A workspace can be stale without warning beyond the freshness timestamp.
- Jobs depend on a local worker for Playwright sources; an offline worker means those sources cannot run.
- The new-since marker is per browser (localStorage), not per user or device.

## Data quality

- YouTube/GNews/TikTok scraping can break when markup changes; there is no SLA.
- Duplicate canonicalization is best-effort; different URLs can represent the same content.
- Term extraction quality varies by language and source.
- Item editing is manual; there is no bulk enrichment or entity resolution.
- Ads data is a sample, not a census.

## AI

- 20 LLM calls per workspace per day, shared across conclusion/content/plan.
- 15-second timeout; 12 items/12 terms per prompt; rule-based fallback may be generic.
- No model choice, no BYOK for AI, no prompt editor, no evaluation harness for output quality.
- AI output is a draft and must be reviewed; the product does not verify claims automatically.

## Analysis and planning

- The analysis canvas is manual; there is no automatic finding generation beyond AI assist.
- The content plan is a strategy/pillars/calendar workspace; no social publishing, no calendar sync, no approval workflow.
- No client collaboration inside a workspace; clients are read-only share links.
- No version diff UI beyond revision history; conflict detection is revision-based.

## Platform and access

- No public signup, trial, checkout, billing, invoices, or entitlement system.
- Invite-only; no self-serve onboarding.
- No SSO/SAML, SCIM, audit-log export, data residency, or certification.
- No native mobile app or public customer API.
- No offline mode; the app is server-rendered and network-dependent.

## UX and measurement

- No product analytics or funnel; activation and retention are invisible.
- No in-app guidance beyond get-started/empty states.
- No email/SMS lifecycle, re-engagement, churn survey, or referral.
- Thai/English only; no other locales.
- Large-table performance and long-session behavior are not benchmarked.

## Commercial

- No price, plan, packaging, or willingness-to-pay evidence.
- No cost-to-serve measurement or margin model; provider bills were not available.
- No customer case study or outcome proof.
- The login copy promises "leads"; no leads feature exists.

## Legal and compliance

- Scraping sources carry terms-of-service and reliability risk; the product has no legal review recorded.
- PDPA compliance for marketing tracking is not implemented because there is no marketing tracking.
- No DPA, subprocessor list, or security questionnaire package is present.

## How to communicate limitations

- Name the source and time on every result.
- Say "ตัวอย่างที่เก็บได้" (collected sample) rather than "ทั้งหมด" (everything).
- Say "ช่วยร่าง" (helps draft) rather than "วิเคราะห์อัตโนมัติ" (automatic analysis).
- Say "แชร์แบบอ่านอย่างเดียว" (read-only share) rather than "พอร์ทัลลูกค้า" (client portal).
- Never use "real-time", "all platforms", or "leads" until the capability exists.
