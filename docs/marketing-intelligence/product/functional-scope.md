# Functional Scope

This document separates what the product does from what it does not. Feature IDs refer to `product/modular-feature-catalog.md`.

## In scope and working

- Invite-only authentication, password reset, language, and theme (F-01, F-03–F-06).
- Workspaces, switching, roles, invites, shares, lifecycle (F-07–F-12).
- Source registry, health, integration setup, availability limits (F-13–F-16).
- Search Now, job queue, YouTube, Google News, web search, Google Trends, Wikipedia (F-17–F-23).
- Overview, items table, item edit, archive/trash, new-since, terms, ads display, CSV import/export (F-28–F-35).
- Analysis workbench, AI conclusions/content/plan, content plan, client share (F-36–F-40).
- Settings, usage/quota, health/variants (F-41, F-42, F-44).

## In scope but conditional or partial

- Google sign-in (F-02): present, observed disabled.
- TikTok search (F-24), Facebook Ads (F-25), TikTok Ads (F-26): worker/session-dependent, fragile.
- AI live output (F-37–F-39): needs a Gemini key; quota and fallback.
- Device agent (F-43): runtime exists, disabled in prod.
- GDELT collector (F-27): blocked/disabled.

## Out of scope today

- Public signup, trial, checkout, billing, invoices, entitlements, seat management.
- Always-on monitoring, scheduling, alerts, email digests.
- Instagram, LINE, Pantip, X/Twitter, Reddit, LinkedIn collection.
- Advertising-spend estimates, engagement-rate benchmarks, sentiment scoring, influencer discovery.
- CRM, leads, outreach, pipeline, or sales automation.
- Publishing to social platforms, calendar sync, or approval workflows.
- Native mobile apps, browser extensions, or public APIs for customers.
- Security certification, SSO/SAML, audit-log export, data residency options.
- Multi-language UI beyond Thai/English.

## Scope boundaries that matter for marketing

- **"Plan" is a content plan**, not a subscription plan. Do not use "Plan" in pricing copy without qualification.
- **"Ads" means collected ad items**, not live ad-library search. The collectors are worker/session-dependent.
- **"Trends" means the Thailand daily trending RSS**, not arbitrary keyword interest-over-time.
- **"AI" means a drafting aid with a 20-call daily cap**, not an autonomous analyst.
- **"Share" means a read-only, expiring link with a keyword scope**, not a client portal.
- **"Workspace" is the tenant boundary**; there is no cross-workspace search or reporting.

## Delivery phases (as implemented, not planned)

1. Core collection and items (YouTube, Google News, legacy fetch/refresh jobs).
2. Workspaces, roles, invites, shares, limits.
3. Source connections, integrations, worker heartbeats.
4. Device agent protocol and tables (disabled in prod).
5. Analysis workbench, revisions, AI outputs, quotas.
6. Thai signal sources (Google Trends, Wikipedia) and web search.
7. CSS architecture and UI polish (current uncommitted work).

## Non-goals for the next 90 days (recommendation)

- Building a scheduler or always-on monitoring.
- Adding five new platforms before the current sources are proven.
- Building billing before a paid pilot is sold.
- Building a public API before a customer asks.
- Replacing the manual workflow with autonomous agents.

These are recommendations, not decisions. See `03-decision-brief.md`.
