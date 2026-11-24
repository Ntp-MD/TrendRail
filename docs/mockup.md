# Mockup as a UI review surface

The mockup is a fixture-only build of the dashboard. It needs no login, Supabase, or workers. Use it
to review layout and copy without touching production data.

The product currently collects only after a user starts a request. Scheduled or continuous
collection is not shown as an available feature. The Device Agent is paused and omitted from the
mockup.

Run `npm run dev:mockup` and open `http://127.0.0.1:3000/`. The production-backed app runs
separately with `npm run dev:prod -- 3001` at `http://127.0.0.1:3001/`. There is no `/mock` path or
proxy.

## Fixture ownership

- `apps/web/lib/mock/fixtures.ts` contains generated base data from a read-only production snapshot.
  Regenerate it with `scripts/generate_fixtures.mjs`; do not hand-edit its data blocks.
- `apps/web/lib/mock/previews.ts` contains hand-maintained sample UI state such as source
  connections, AI outputs, business profile, and quota.

Never copy production workspace data into fixtures without explicit authorization. Fixtures are
demonstration data, not market evidence.

## Adding or removing a feature

- Keep the mockup aligned with the product that is currently available. Do not add a preview for a
  paused or unapproved method.
- Add or remove the relevant fixture and page selector in the same change.
- Keep the mockup offline; it must never call Supabase or application APIs.

## Checks

Run `npm run audit:mockup` after UI or fixture changes. It clears its own screenshot directory,
opens every `/live` route in headless Chromium, and fails if a page is missing, a selector is
absent, or the page calls Supabase or `/api/`. Check both languages through the language switch.

Browser checks must stay headless and must never attach to the owner's browser.
