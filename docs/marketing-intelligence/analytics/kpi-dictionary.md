# KPI Dictionary

**Status:** Proposed. No metric is currently measured unless marked VERIFIED. Windows are closed windows; do not divide a full-period denominator by a partial-period numerator.

## Acquisition

### KPI-01 — Qualified conversations
- **Purpose:** sales learning.
- **Formula:** conversations that meet ICP + problem fit.
- **Window:** weekly.
- **Source:** manual pipeline sheet.
- **Status:** manual, not instrumented.

### KPI-02 — Demo click-through
- **Purpose:** landing/demo resonance.
- **Formula:** demo clicks ÷ landing views.
- **Window:** weekly/monthly.
- **Source:** analytics (future).
- **Status:** UNKNOWN.

### KPI-03 — Access request rate
- **Purpose:** landing conversion.
- **Formula:** access requests ÷ landing views.
- **Window:** weekly.
- **Source:** form + analytics.
- **Status:** UNKNOWN.

## Activation

### KPI-04 — Invite acceptance
- **Formula:** invites accepted ÷ invites sent.
- **Window:** 7 days.
- **Source:** invite events.
- **Status:** UNKNOWN.

### KPI-05 — First collection
- **Formula:** users with a completed collection ÷ invited users.
- **Window:** 7 days.
- **Source:** collection events.
- **Status:** UNKNOWN.

### KPI-06 — Time to first collection
- **Formula:** median time from first login to first completed collection.
- **Window:** 7 days.
- **Source:** events.
- **Status:** UNKNOWN.

### KPI-07 — First analysis
- **Formula:** users with a saved analysis ÷ users with a collection.
- **Window:** 7 days.
- **Source:** analysis events.
- **Status:** UNKNOWN.

### KPI-08 — First share
- **Formula:** users with a created share ÷ users with a saved analysis.
- **Window:** 30 days.
- **Source:** share events.
- **Status:** UNKNOWN.

## Retention

### KPI-09 — Second collection
- **Formula:** users with a second collection ÷ activated users.
- **Window:** 30-45 days.
- **Source:** events.
- **Status:** UNKNOWN.

### KPI-10 — Monthly active workspace
- **Formula:** workspaces with a collection and an analysis in the month ÷ active workspaces.
- **Window:** calendar month.
- **Source:** events.
- **Status:** UNKNOWN.

### KPI-11 — Share view rate
- **Formula:** shares with at least one view ÷ shares created.
- **Window:** 30 days.
- **Source:** `workspace_shares.view_count`.
- **Status:** VERIFIED data exists in the database; not reported.

## Revenue

### KPI-12 — Pilot conversion
- **Formula:** pilots that continue to paid ÷ pilots started.
- **Window:** 30 days after pilot end.
- **Source:** manual.
- **Status:** UNKNOWN.

### KPI-13 — ARPU
- **Formula:** monthly recurring revenue ÷ paying workspaces.
- **Window:** month.
- **Source:** billing (future).
- **Status:** no billing.

### KPI-14 — Gross margin
- **Formula:** (revenue − cost to serve) ÷ revenue.
- **Window:** month.
- **Source:** provider bills + usage.
- **Status:** UNKNOWN.

### KPI-15 — LTV/CAC
- **Formula:** LTV ÷ CAC; LTV = ARPU × margin ÷ churn.
- **Window:** cohort.
- **Source:** billing + acquisition costs.
- **Status:** UNKNOWN.

## Guardrails

- No metric is a target until a baseline exists.
- Do not report a rate on a cohort whose window has not closed.
- Do not mix mockup and prod data.
- Do not use vanity metrics (page views, likes) as success.
