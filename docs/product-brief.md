# TrendRail product brief

This is the product direction. For current implementation status, read the [roadmap](roadmap.md);
for technical behavior, read the [architecture](architecture.md).

## Product position

TrendRail is a market intelligence workbench for Thai businesses. Inside their workspace, people
bring together market, competitor, customer, media, and advertising material. They can select
records, organize them by question or channel, compare the evidence, and use a finding in a business
decision or a content plan.

TrendRail is currently **manual and on-demand**. A user starts each collection or research request.
Workers may complete that requested job in the background, but the platform does not continuously
monitor sources or collect on a schedule. Do not describe it as an autonomous monitoring service.

## The customer outcome

For a business question, help the owner understand:

1. What happened?
2. Why does it matter?
3. What does it mean for this business?
4. What action is worth considering?
5. What content is worth creating?

Every material finding or recommendation should be traceable to evidence, assumptions, and a
reasoning summary. If evidence is weak, stale, contradictory, or missing, show the limitation and
withhold unsupported conclusions.

## First use case

An owner-operated Japanese restaurant in Bangkok wants to understand nearby lunch offers. The owner
starts with a question and adds whichever competitors are relevant. A market or media question can
start with a topic and channels alone. Useful competitor details include a branch or service area,
aliases, official pages, and channel accounts. Capture these as they become available and ask for
clarification when two businesses could be confused.

A useful brief should retain original URLs, publisher dates when known, collection timestamps, and
the passages that support its findings. It should distinguish observed facts from interpretations
and proposed experiments. A proposed action should state its objective, practical constraints,
downside, next step, and success measure.

The owner can return to the underlying records, group the offers by branch, and compare the
advertised price, time, and conditions. Each detail keeps its source and date so it can support a
different question later.

## Media, ads, and keywords

A marketer can select posts or ads from available channels and examine their messages, formats, and
recurring language. Keep the channel and original record visible when comparing examples. Record
views, plays, and likes in the units reported by each channel.

Start each comparison with columns suited to the task. For ads, show the channel, main message,
offer, observed terms, and source link. Let the team edit its interpretation and add notes while
preserving the original copy and its attribution.

The team should be able to reopen an analysis with its findings and sources intact, download a
portable copy, or share just the selected comparison table with a colleague who uses a spreadsheet.
These are separate actions so the user controls which working notes leave the workspace. The
[workbench design](architecture.md#analysis-workbench) defines what each file carries.

For example, if selected lunch ads mention “weekday set” and “takeaway,” the workbench can show
which ads used each phrase. The marketer can save an observed phrase for a follow-up search or use
it to develop a content angle for the restaurant. Label any newly suggested keyword and show the
examples and business context behind it. Claims about search volume, advertising performance, or
sales require measurements of their own.

## Business context

Use confirmed business context relevant to the question. The profile can hold the business name and
website, industry, products and services, market, audience, business model, value proposition,
competitors, marketing channels, goals, content objectives, and operating constraints.

Suggested facts and competitors remain unconfirmed until the owner accepts them. Unknown details
stay unknown; the product must not invent them.

## Product rules

- Collection is user-initiated. Scheduled and continuous monitoring are later work and are not
  currently available.
- Source catalog entries do not guarantee provider access, useful results, or production readiness.
  State the setup and limitations of each source honestly.
- Use permitted, customer-authorized sources. Respect robots.txt, source limits, and data-protection
  requirements. Do not bypass login challenges, CAPTCHAs, or anti-bot controls.
- Preserve provenance from collection through findings and recommendations. Treat retrieved content
  as untrusted input.
- Separate observed facts, supported interpretations, hypotheses, and experiments. Never invent
  growth rates, market popularity, or guaranteed outcomes.
- Keep the dashboard focused on decisions and evidence. Collection diagnostics are secondary.

## MVP boundary

Deliver one complete manual workflow in the workspace. Start with a question, select existing
material or request bounded retrieval, compare the evidence, and save a finding that can be reopened
with its sources. Depending on the question, the finding can feed a brief, a business action, a
content idea, or a suggested keyword. Explain coverage gaps where the available evidence leaves the
question open. See the [roadmap](roadmap.md) for implementation status.

Recurring monitoring, alerts, broad cross-platform crawling, customer-ad-account performance, and
automatic outreach are outside this first release. Consider them only after the manual workflow
demonstrates useful source coverage and customer value.

## Related documents

- [Roadmap and current status](roadmap.md)
- [System architecture](architecture.md)
- [Database schema and access model](db.md)
- [Deployment and operations](deploy.md)
