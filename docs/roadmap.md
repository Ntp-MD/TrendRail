# TrendRail roadmap

Status snapshot: 21 November 2026. This document is the source of truth for delivery status and open release gates. The [Product Brief](product-brief.md) defines the intended customer outcome; the [architecture](architecture.md), [database](db.md), and [deployment guide](deploy.md) describe the current implementation.

## Operating model

TrendRail collects data only after a user starts a request. Background workers can execute requested jobs; they do not create collection schedules. There is no continuous monitoring, recurring brief, or alert scheduler in the current product.

Do not confuse a source being listed in code with a source being reliable or ready for customer use. The runtime registry is in [sources.ts](../apps/web/lib/data/sources.ts), the collector allowlist is in [registry.py](../backend/collectors/registry.py), and the customer-device protocol lists only its supported sources in [protocol.json](../backend/device_agent/protocol.json).

## What exists today

- The web app has Overview, items, ads, ideas, content planning, sources, keywords, and settings. AI summaries, SWOT, content generation, and the content plan are available over collected items.
- Search Now exposes five source choices: YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads. Some use browser sessions; a source choice is not a promise that the provider will return usable results.
- The Python collector registry enables Google News and GDELT for dry-run collection. GDELT has returned HTTP 429. Google News is also available through Search Now; count it once when describing source coverage.
- The source catalog also contains planned, manual-only, and removed rows. Those rows are not active automated collectors.
- The Device Agent code supports manually requested TikTok, Facebook Ads, and TikTok Ads jobs, but the owner paused this method on 21 November 2026. It is not an active collection path and does not add scheduled collection.
- The research planner, bounded discovery, extraction, and attribution pipeline work against fixtures. The fixture report is explicitly not live market evidence: coverage is partial, with a missing competitor and an unknown publication date. See the [coverage report](research/2026-11-20-coverage-pilot-fixtures.md).

## What is not ready

- The complete business-intelligence workflow is not yet available end to end: a confirmed profile and competitors do not yet produce a saved, versioned brief with durable claim-to-passage citations and report history.
- Real source coverage has not passed. A trial Google News probe returned 14 results, mostly older listicles and redirect URLs. A packaged TikTok Ads attempt completed with zero items. GDELT returned 429. Non-zero packaged results and headed-to-headless session reuse remain unverified for TikTok, Facebook Ads, and TikTok Ads.
- Scheduled monitoring, recurring briefs, alerts, and notification delivery are not implemented.
- The last production health check observed on 21 November 2026 at 11:17 UTC reported the Node and Python workers offline with stale heartbeats. Recheck worker health before any production job pilot.

## Delivery order

### 1. Prove source coverage for one business question

Use owner-confirmed business and competitor inputs for the Bangkok restaurant scenario. Run bounded discovery and permitted page extraction. Record queries, source URLs, dates, passages, failures, and skip reasons. The gate passes only when a reviewer can substantiate both a competitor observation and a relevant market or news signal from original evidence. Otherwise document the gap and revise only the source or query that failed.

### 2. Complete one manual research workflow

Add confirmed market and competitor context to the existing profile flow. A user starts one scoped research job from the normal dashboard. Save the question, context snapshot, source outcomes, evidence passages, report version, and citations. The owner must be able to reopen the brief and inspect why each finding was included.

### 3. Make recommendations reviewable

Separate facts, interpretations, and experiments. Link each action and content direction to evidence. Show uncertainty, downside, practical steps, and a success measure. When evidence is insufficient, publish the limitation instead of an action.

### 4. Run the owner-confirmed pilot

Use a disposable pilot workspace and permitted sources. Have a reviewer compare the saved passages with the original pages and decide whether the recommendation is useful. Record the source coverage, elapsed time, cost where measurable, and the owner's decision. Do not enable paid calls without an approved cap.

### Later: recurring intelligence

Consider opt-in weekly monitoring and alerts only after the manual workflow passes its coverage and usefulness gates. Define schedules, deduplication, missed runs, delivery consent, and operational ownership before implementation.

## Device Agent status: paused

The owner paused the Device Agent method on 21 November 2026. Production is set to `DEVICE_AGENT_ENABLED=0`; the code hides device selection and pairing while the machine API rejects agent requests. The existing paired-device record is retained; a read-only check after deployment found zero device-targeted jobs. No data was deleted. Close the local agent if it is open; the server cannot stop a Windows process remotely.

The code and [verification plan](superpowers/plans/2026-11-20-customer-device-worker.md) remain in the repository, but this method is not part of the active delivery roadmap. Reconsider it only after an explicit product decision and completion of its provider, SQL concurrency, and rollout gates.

## Owner inputs needed for the next release gate

- Confirm the restaurant, market, competitors, topic, and question for the real coverage run.
- Approve which public pages and provider sessions may be used.
- Keep incremental provider spend at zero unless a specific budget is approved.
- Review whether an evidence-backed recommendation is useful before expanding the product scope.

Do not add sources, scheduled collection, external notifications, or new dependencies to solve a hypothetical future need. Advance only when the current gate produces evidence of a real gap.
