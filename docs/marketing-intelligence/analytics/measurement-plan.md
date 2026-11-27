# Measurement Plan

**Status:** Draft. No measurement exists today. This plan starts with a manual baseline.

## Principles

- Measure the job, not vanity.
- Define the window before the number.
- Use one source of truth per metric.
- Small samples are directional; do not over-claim.
- No PII in analytics.

## Phase 0 — Manual baseline (weeks 1-4)

- A pipeline sheet: source, segment, conversation date, demo, pilot, price, outcome.
- A product sheet for each pilot: first collection, first analysis, first share, second run.
- A weekly 30-minute review.
- No new tools required.

## Phase 1 — Marketing instrumentation (weeks 3-8)

- Landing page + access form with UTMs and referrer.
- Plausible/Umami for page views and demo clicks.
- Search Console.
- Consent notice and privacy update.
- Events: `landing_viewed`, `demo_clicked`, `access_requested`.

## Phase 2 — Product instrumentation (weeks 6-10)

- PostHog or equivalent with the event taxonomy.
- Events: collection started/completed/failed, analysis saved, share created/viewed, AI call succeeded/failed.
- Server-side events for invite/collection/share.
- A dashboard: activation funnel, second-run rate, share view rate.

## Phase 3 — Experiments (after 30 days of baseline)

- One experiment at a time.
- Pre-register metric, sample, and kill condition.
- Do not call directional changes winners.

## Dashboard specification

- **Acquisition:** visits, demo CTR, access requests, qualified conversations.
- **Activation:** invite acceptance, first collection, time to first collection, first analysis, first share.
- **Retention:** second collection, monthly active workspace, share view rate.
- **Revenue (future):** pilots, conversion, ARPU, churn, gross margin.
- **Content:** organic impressions/clicks, demo clicks per piece.

## Review cadence

- Weekly: pipeline and pilot progress.
- Monthly: funnel, content, experiments.
- Quarterly: ICP, pricing, channel mix, plan recalibration.

## Data governance

- One owner for the event taxonomy.
- Document changes and version events.
- Keep a data dictionary.
- Delete or anonymize data per policy.
- No customer data in the repo or screenshots.

## What not to measure

- Likes/followers as a primary KPI.
- Page views without a conversion link.
- AI calls as a success metric (usage is not value).
- Number of sources as a value metric.

## First target

A complete baseline for 10 pilot users: first collection, first analysis, first share, second run. If this cannot be measured manually, do not add analytics tools yet.
