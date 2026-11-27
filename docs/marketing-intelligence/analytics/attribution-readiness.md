# Attribution Readiness

**Current state:** No attribution. No UTM capture, analytics, CRM, or ad pixels. The product is invite-only, so the first touch is usually a founder conversation.

## What is missing

- A landing page with UTM parameters.
- A form that stores `utm_source`, `utm_medium`, `utm_campaign`, `referrer`, and `landing_page`.
- A user/workspace record that keeps the first touch and the conversion event.
- A CRM or pipeline sheet with source.
- Search Console and web analytics.
- Consent-aware tracking.

## Minimum viable attribution (manual-assisted)

1. Every public link uses a UTM (`?utm_source=linkedin&utm_medium=social&utm_campaign=agency-launch`).
2. The access form stores the UTMs and referrer in a hidden field.
3. The founder records the source in the pipeline sheet.
4. The pilot record keeps source, segment, price, and outcome.
5. Report source → conversation → demo → pilot → paid manually.

This is enough to learn which channel produces pilots; it is not multi-touch attribution.

## Later: product analytics

- PostHog/GA4 with first-touch and last-touch properties.
- Identify the workspace, not the person, for B2B reporting.
- Keep PII out of event payloads.
- Use server-side events for invite/collection/analysis/share.

## Attribution caveats

- Small sample sizes make channel comparisons unreliable; do not over-interpret.
- Founder-led sales often has no digital touch.
- Word-of-mouth and community are hard to attribute; ask "how did you hear about us?" in the form.
- Do not use last-click alone to kill a channel that creates demand earlier.

## Privacy

- PDPA: notice, lawful basis, minimal data, retention, DPA.
- No ad pixels until ads and consent exist.
- No cross-site tracking.
- Do not send customer names, emails, item titles, or share tokens to analytics.

## Readiness score

- Tracking: 0/5.
- Pipeline source capture: 1/5 (manual only).
- Billing/revenue linkage: 0/5.
- Privacy/consent: 2/5 (essential cookies only; no analytics notice).
- Reporting: 0/5.

## Recommendation

Start with UTMs + form fields + a pipeline sheet. Add product analytics for activation. Do not attempt multi-touch attribution before 20 pilots.
