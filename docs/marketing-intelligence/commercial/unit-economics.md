# Unit Economics

**Status:** Framework with no verified inputs. No revenue, billing, usage, CAC, or retention data exists.

## Required definitions

- **ARPU:** average monthly revenue per paying workspace.
- **Gross margin:** (revenue − cost to serve) ÷ revenue.
- **CAC:** all acquisition costs (founder time, content, tools, events, ads) ÷ new paying customers.
- **Retention:** the share of a cohort still paying after N months, measured on closed windows.
- **LTV:** ARPU × gross margin ÷ monthly churn (or a cohort-based sum).
- **LTV/CAC:** health benchmark >3 for a durable SaaS; not a guarantee.
- **Payback:** CAC ÷ (ARPU × gross margin) in months.

## Scenario inputs (hypotheses)

- ARPU: ฿990, ฿1,990, or ฿2,990/month.
- Gross margin: 70-85% before support at pilot volume; support can push it lower.
- Monthly churn: 3-8% (hypothesis for SMB SaaS; unverified).
- CAC: ฿3,000-15,000 (founder-led/content; unverified).

## Scenario outputs (formula-based, not forecasts)

At ฿1,990 ARPU, 80% margin, 5% monthly churn:
- Gross profit/workspace/month = ฿1,592.
- LTV = ฿1,592 ÷ 0.05 = ฿31,840.
- CAC ฿5,000 → LTV/CAC = 6.4; payback = 3.1 months.
- CAC ฿15,000 → LTV/CAC = 2.1; payback = 9.4 months.

At ฿990 ARPU, 75% margin, 5% churn:
- Gross profit = ฿743.
- LTV = ฿14,850.
- CAC ฿5,000 → LTV/CAC = 2.97; payback = 6.7 months.
- CAC ฿3,000 → LTV/CAC = 4.95; payback = 4.0 months.

These are arithmetic illustrations, not predictions. The assumptions are unverified.

## What must be measured in the pilot

- Actual price paid (not list).
- Actual usage (AI calls, searches, storage).
- Actual support minutes.
- Actual second-month retention.
- Actual acquisition cost (founder hours × rate + spend).

## Decision thresholds (proposed)

- Do not scale paid acquisition until payback <6 months and LTV/CAC >3 on a real cohort.
- Do not raise price until the pilot shows the monthly ritual is retained.
- Do not add a free tier until the paid tier converts.

## Missing data

- Revenue, churn, CAC, gross margin, support cost, token cost, payment fees.
- Customer lifetime and expansion.
- Price sensitivity.

## Guardrail

Every number above is an ASSUMPTION. Do not put these scenarios in an investor deck as forecasts. Replace the inputs with measured pilot data first.
