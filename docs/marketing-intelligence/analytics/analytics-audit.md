# Analytics Audit

**Observed:** 2026-11-27. **Scope:** repository instrumentation and public surface.

## Finding

TrendRail has no product or marketing analytics. It has operational logging:

- `apps/web/proxy.ts` logs request id, method, path, status, duration, and errors.
- `lib/log-event.ts` writes structured events for claims, job failures, exports, and imports.
- Workers log job progress and errors.
- No GA4, GTM, PostHog, Mixpanel, Amplitude, Plausible, Umami, pixel, or CAPI.
- No consent banner for analytics (only an essential-cookie notice).
- No UTM handling, landing page, or conversion event.
- No Search Console or sitemap.

## Consequences

- Activation, retention, and conversion are unknown.
- Marketing cannot attribute a pilot to a channel.
- Onboarding changes cannot be evaluated.
- Pricing and packaging decisions lack usage evidence.
- The share-link value cannot be measured beyond a view count in the database.

## What is measurable today

- Job status and progress in `jobs` (operational).
- AI usage counts in `ai_outputs` (quota).
- Share view count and last viewed timestamp in `workspace_shares`.
- Request logs (volume/status, not user behavior).
- Test results and build status (engineering).

These are not a product analytics system.

## Recommended minimum stack

- **Product analytics:** PostHog Cloud (EU region if available) or a self-hosted option; privacy-first, consent-aware.
- **Web analytics:** Plausible/Umami for the marketing site; no ad pixels until ads exist.
- **Search Console:** verify the marketing domain.
- **Error monitoring:** Sentry or equivalent (optional but useful).
- **Warehouse:** not needed at pilot volume; export events to a sheet/CSV.

## First events to instrument

Landing view, demo click, access request, invite sent, invite accepted, login, workspace created/selected, collection started/completed/failed, item opened, analysis saved, share created/viewed, AI call succeeded/failed, export.

## Privacy

- PDPA applies. Use a lawful basis, a clear notice, minimal data, retention limits, and a DPA with the analytics vendor.
- Do not send item titles, customer names, or share tokens to analytics.
- Hash user IDs; keep workspace IDs internal.
- No ad pixels or cross-site tracking without consent.

## What cannot be claimed

- No traffic, conversion, retention, or engagement numbers.
- No channel attribution.
- No experiment results.

## Priority

1. Landing + demo + access events (marketing).
2. First collection/analysis/share events (product).
3. Search Console + UTM.
4. A simple dashboard.
5. Experiments after 30 days of baseline.
