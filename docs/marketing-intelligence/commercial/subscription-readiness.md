# Subscription Readiness

**Current state:** No subscription system. No plan, price, trial, checkout, invoice, entitlement, dunning, tax, or cancellation flow. The code comment in `lib/workspaces/limits.ts` says "v1, no paid plan".

## What exists that helps

- Workspace limits (3 owned + 2 shared) and roles can map to packaging.
- AI quota (20/day) is a natural usage meter.
- Usage RPC shows DB footprint.
- Invite-only access and an owner/admin model.
- Share links and exports are gateable features.
- A clean variant model (prod/mockup) for testing.

## What is missing

- Billing provider and checkout.
- Plan/entitlement data model.
- Trial and grace-period logic.
- Invoice/receipt and tax handling (Thailand VAT).
- Upgrade/downgrade/proration.
- Failed-payment/dunning.
- Cancellation and data-retention policy.
- Admin console for comps/refunds.
- Terms of service and refund policy.
- Revenue recognition and reporting.

## Recommended path

1. **Sell a pilot without billing.** Issue a manual invoice (or a simple payment link) for a 30-day pilot. Define scope and deliverables in writing.
2. **Track entitlements manually.** Use a sheet: workspace, plan, start/end, price, limits.
3. **Instrument usage first.** AI calls, searches, storage, seats.
4. **Choose a provider** only after 2-3 paid pilots. Options: Stripe (global cards), a Thai gateway (PromptPay/cards), or a merchant-of-record. Compare fees, tax handling, and Thai payment methods.
5. **Build the minimum:** plan table, entitlement check, checkout link, webhook, invoice, cancel.
6. **Add dunning and tax** before scaling.

## Entitlement model (proposed)

- Plan: pilot, starter, team, agency.
- Seats: 2/5/10 (proposal; current roles have no seat limit).
- Workspaces: 1/3/5 (current cap is 3 owned; a higher tier needs a limit change).
- AI calls/day: 20 (current) or a higher cap (needs a product change).
- Share expiry: 3/7/15/30 (all current).
- Exports: on/off.
- Support: email/priority.

**Do not market limits that the product does not enforce.** A price sheet that promises 5 workspaces while the database caps at 3 is a refund waiting to happen.

## Readiness score

- Product fit for packaging: 4/5.
- Billing infrastructure: 0/5.
- Pricing evidence: 0/5.
- Terms/privacy: 2/5 (privacy page exists; terms/refund unclear).
- Operational readiness: 2/5.

## Recommendation

Do not build subscription billing yet. Run 2-3 paid pilots with manual invoicing, measure retention and usage, then build the smallest billing flow for the winning plan. This is a recommendation; the owner decides.
