# Experiment Backlog (Conversion)

**Status:** Prioritized hypotheses. None has run. Each needs a metric, sample, and kill condition.

## P0 — Landing and access

### X-01 — Replace login-first `/` with a landing page
- **Hypothesis:** A public landing with a demo CTA increases access requests vs the login screen.
- **Metric:** access requests per 1,000 visits.
- **Sample:** 1,000 visits or 30 days.
- **Kill:** no requests after 1,000 visits; revisit the offer.
- **Effort:** medium (routing + page).

### X-02 — Add an access-request form
- **Hypothesis:** A 5-field form converts more than "ask the owner".
- **Metric:** form start → submit.
- **Sample:** 100 starts.
- **Kill:** <20% completion; shorten the form.
- **Effort:** low.

### X-03 — Demo-first CTA
- **Hypothesis:** "ดูเดโม" converts better than "ขอเข้าใช้งาน" for cold traffic.
- **Metric:** demo click → request.
- **Sample:** 300 visits per arm.
- **Kill:** no difference after 4 weeks.
- **Effort:** low.

## P1 — First run

### X-04 — Guided first collection
- **Hypothesis:** A 3-step guided collection increases first-collection completion within 24h.
- **Metric:** first collection / invited user.
- **Sample:** 20 invited users.
- **Kill:** <30%; interview drop-offs.
- **Effort:** medium-high.

### X-05 — Source failure message
- **Hypothesis:** A clear "source failed, here is why" state reduces abandonment.
- **Metric:** retry or alternate-source action after a failure.
- **Sample:** 20 failures.
- **Kill:** no retry lift; investigate.
- **Effort:** low-medium.

### X-06 — Sample item in empty state
- **Hypothesis:** A labeled sample item helps a new user understand the output.
- **Metric:** first analysis saved.
- **Sample:** 20 users.
- **Kill:** no lift.
- **Effort:** low.

## P2 — Share and team

### X-07 — Share recipient explainer
- **Hypothesis:** A short explainer increases client link opens/returns.
- **Metric:** share view → return view.
- **Sample:** 20 shares.
- **Kill:** no difference.
- **Effort:** low.

### X-08 — Teammate notification
- **Hypothesis:** Notifying a teammate when an analysis is saved increases repeat collaboration.
- **Metric:** second revision by another user.
- **Sample:** 10 workspaces.
- **Kill:** no lift.
- **Effort:** medium (product change).

## Rules

- One variable per test.
- Pre-register the metric and sample.
- Do not call a directional change a winner.
- Record results in the shared context only after approval.
- Do not run experiments that require customer data without consent.

## Priority order

X-01 → X-02 → X-03 → X-04 → X-05 → X-07 → X-06 → X-08.
