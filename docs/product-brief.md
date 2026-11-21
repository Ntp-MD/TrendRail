# TrendRail product brief

This is the product direction. For current implementation status, read the [roadmap](roadmap.md); for technical behavior, read the [architecture](architecture.md).

## Product position

TrendRail helps Thai businesses turn relevant market, competitor, customer, and news signals into better business and content decisions. It is a business-intelligence product. Search and collection are supporting tools, not the customer outcome.

TrendRail is currently **manual and on-demand**. A user starts each collection or research request. Workers may complete that requested job in the background, but the platform does not continuously monitor sources or collect on a schedule. Do not describe it as an autonomous monitoring service.

## The customer outcome

For a business question, help the owner understand:

1. What happened?
2. Why does it matter?
3. What does it mean for this business?
4. What action is worth considering?
5. What content is worth creating?

Every material finding or recommendation should be traceable to evidence, assumptions, and a reasoning summary. If evidence is weak, stale, contradictory, or missing, show the limitation and withhold unsupported conclusions.

## First use case

Start with an owner-operated Japanese restaurant in Bangkok deciding how to respond to nearby lunch offers. The owner confirms the business profile, three competitors, topic, and question, then starts a manual research run.

A useful brief should retain original URLs, publisher dates when known, collection timestamps, and the passages that support its findings. It should distinguish observed facts from interpretations and proposed experiments. A proposed action should state its objective, practical constraints, downside, next step, and success measure.

This is the MVP target, not a claim that the complete workflow is already shipped. See the [roadmap acceptance gates](roadmap.md).

## Business context

Recommendations depend on a confirmed profile containing the business name and website, industry, products and services, market, audience, business model, value proposition, competitors, marketing channels, goals, content objectives, and operating constraints.

Suggested facts and competitors remain unconfirmed until the owner accepts them. Unknown details stay unknown; the product must not invent them.

## Product rules

- Collection is user-initiated. Scheduled and continuous monitoring are later work and are not currently available.
- Source catalog entries do not guarantee provider access, useful results, or production readiness. State the setup and limitations of each source honestly.
- Use permitted, customer-authorized sources. Respect robots.txt, source limits, and data-protection requirements. Do not bypass login challenges, CAPTCHAs, or anti-bot controls.
- Preserve provenance from collection through findings and recommendations. Treat retrieved content as untrusted input.
- Separate observed facts, supported interpretations, hypotheses, and experiments. Never invent growth rates, market popularity, or guaranteed outcomes.
- Keep the dashboard focused on decisions and evidence. Collection diagnostics are secondary.

## MVP boundary

Deliver one complete manual workflow for a confirmed business question: profile and competitor context, bounded source retrieval, saved evidence, a reviewable brief, and an evidence-backed action or content direction when warranted. Explain coverage gaps instead of filling them with guesses.

Recurring monitoring, alerts, broad cross-platform crawling, customer-ad-account performance, and automatic outreach are outside this first release. Consider them only after the manual workflow demonstrates useful source coverage and customer value.

## Related documents

- [Roadmap and current status](roadmap.md)
- [System architecture](architecture.md)
- [Database schema and access model](db.md)
- [Deployment and operations](deploy.md)
