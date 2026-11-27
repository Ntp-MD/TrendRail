# Product Profile

**Product:** TrendRail
**Version observed:** 0.8 (shown in the app shell)
**Category:** Thai-first social and ads intelligence workspace with content planning
**Stage:** Invite-only beta; no paid plan, no public signup, no billing
**Revision:** 530ebebd4d30d278a1e1cafdc12a4cd8ab38411c + uncommitted working tree, audited 2026-11-27

## What it is

TrendRail is a web console for a small Thai team that needs to turn social, news, and ad signals into a content decision. A user starts a manual collection from a keyword or a saved profile, chooses sources and a freshness window, and reviews the collected items in a workspace. The workspace then supports item triage, an analysis canvas with findings and business actions, AI-assisted drafts, a content plan (strategy, pillars, calendar), and a read-only client share link.

It is not an always-on monitor. Collection is user-started, bounded, and source-by-source. The product's value is the workflow around the evidence, not the size of the index.

## Who it is for

The intended buyer, inferred from the product and the live copy, is a Thai SMB owner, marketing lead, content lead, or small agency account lead. The product fits a team of roughly 3-50 people that publishes content and runs paid social, and does not have an analyst or a large listening budget. This is a hypothesis pending interviews.

## What works today

- Invite-only access with Supabase auth, owner/workspace gate, and workspace membership.
- Workspaces with 3 owned and 2 shared slots, owner/admin/editor/viewer roles, custom roles, invites, shares, archive, trash, and transfer rules.
- Search Now across YouTube, Google News, web search, Google Trends Thailand, Wikipedia Thailand, and — through a local Playwright worker — TikTok, Facebook Ads, and TikTok Ads.
- Job queue with lease, progress, cancel, retry, and polling overlay; inline sources run on Vercel, Playwright sources are handed to the worker.
- Item table with filters, sort, pagination, bulk archive/delete, row details, edit, archive, trash with 7-day retention, and NEW markers.
- Overview with a new-since-last-visit card, KPIs, charts, source mix, latest items, and a search entry point.
- Analysis workbench with an evidence library, selected evidence, findings/compare tabs, business action, suggested keywords, coverage gaps, revision history, CSV/analysis import and export, and a share summary.
- AI assistance through Gemini with a rule-based fallback, 20 calls per workspace per day.
- Content plan with strategy, pillars, and calendar steps; AI content drafts from findings; terms/tracked keywords; ads view.
- Settings for account, password, search profiles, business profile, jobs, data, import/export, device sessions, cleanup, and sources.
- Thai/English UI, light/dark theme, responsive shell, mockup variant, exports, and read-only share pages.
- Operational discipline: RLS, service-role boundaries, fail-closed auth, append-only migrations, 398 Python tests, 685 Node tests, build and mockup audit.

## What is partial or conditional

- **TikTok search, Facebook Ads, TikTok Ads:** Playwright sources on the local worker; require sessions and can fail or return partial data.
- **Web search:** depends on the signed Agent Reach/Exa function and service key.
- **AI:** live generation needs a Gemini key; fallback output is rule-based; quota is 20/day/workspace.
- **Device agent:** the runtime, pairing, and job protocol exist, but customer-device collection is disabled in production per the architecture.
- **Google Trends:** the inline source uses the official daily trending RSS for Thailand, not arbitrary keyword interest-over-time.
- **Exports/imports:** CSV paths exist; validation and round-trip behavior vary by surface.
- **Ads:** the product displays collected ads; it does not query ad libraries directly from the web app.

## What does not exist

- Public marketing site, pricing page, signup, trial, checkout, billing, invoices, entitlements.
- Product analytics, funnels, experiments, pixels, consent-based marketing tracking.
- Email/SMS lifecycle, churn surveys, referrals, community, in-app messaging.
- Leads/CRM, outreach, or sales pipeline features.
- Instagram, LINE, Pantip, X, Reddit, or LinkedIn collection.
- Scheduler or always-on monitoring.
- Security certification, external penetration test, or public status page.

## Architecture in one paragraph

Next.js 16 App Router on Vercel serves three variants (prod, mockup, live-retired) from one UI. Supabase Postgres provides auth, data, RLS, and storage. The Python API and collectors run locally; the Node worker handles legacy jobs; the Python worker handles collect jobs; a customer device agent protocol exists but is disabled in prod. Inline collection runs through Next `after()`; Playwright sources are re-queued for the local worker. AI calls Gemini server-side; all writes are service-role and workspace-scoped. The details are in `docs/architecture.md`, `docs/db.md`, and `docs/deploy.md`.

## Strengths

- A complete, coherent workflow from collection to client share — rare in this price segment.
- Strong workspace/permission model for a small product.
- Thai-first copy and Thai signal sources.
- Unusual transparency about limits: variants, source modes, quotas, manual-only collection.
- Engineering discipline: tests, RLS, migrations, documentation, fail-closed gates.
- A public mockup that can be used as a demo without exposing data.

## Weaknesses

- No public acquisition or conversion surface.
- No pricing, billing, or commercial evidence.
- Narrow and fragile source coverage versus the "social intelligence" category.
- Manual-only collection limits the "monitoring" promise and retention habit.
- No analytics, so activation and retention are invisible.
- Brand/category confusion: "Plan" is a content plan; "leads" is a hero word without a feature; "social intelligence" invites enterprise comparison.
- AI quota and fallback quality are not explained in the UI or marketing.

## Strategic read

TrendRail has built the hard part of a small-team research workflow. The next constraint is not feature depth; it is provable demand and a public path to the product. The highest-leverage work is a narrow ICP, a paid pilot, a public landing/demo, truthful claims, and instrumentation. Expanding source coverage before those would add cost without proving the business.
