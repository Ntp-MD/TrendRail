# Mockup as a UX/UI audit surface

The mockup is the fixture-only build of the same dashboard used in prod. It needs no login, no Supabase, and no workers, so it is the safe place to review layout, states, copy, and both languages. `npm run dev:mockup` serves it at `http://127.0.0.1:3000/`; the prod-backed app runs separately with `npm run dev:prod -- 3001` at `http://127.0.0.1:3001/`. There is no `/mock` origin or path prefix.

## Data layers

- Generated base data — `MOCK_ITEMS`, `MOCK_ARCHIVE`, `MOCK_TRASH`, `MOCK_PROFILES`, `MOCK_SOURCE_STATUS`, `MOCK_COLLECTOR_STATS`, `MOCK_COUNTS`, `MOCK_JOBS`, `MOCK_LATEST_ITEM_AT`, and the device job previews (`MOCK_DEVICE_JOBS`, `MOCK_DEVICE_OFFLINE_JOB`, `MOCK_DEVICE_PAUSED_JOB`, `MOCK_DEVICE_RUNNING_JOB`, `MOCK_DEVICE_DONE_JOB`). Produced by `scripts/generate_fixtures.mjs` from a read-only prod snapshot. Do not hand-edit.
- Hand-maintained preview data — `apps/web/lib/mock/previews.ts`: the queued job, source connections, integration settings, AI conclusion/drafts/plan/SWOT, business profile, and quota; `apps/web/lib/mock/agent-fixtures.ts` holds paired-device fixtures and `MOCK_AGENT_STATES`. `fixtures.ts` re-exports the previews, so callers keep one import path while the generator only owns `fixtures.ts`. These exist to exercise UI states, not to mirror prod data.

Never copy production workspace data into fixtures without explicit authorization.

## Adding a feature

- Add or update its preview fixture in `apps/web/lib/mock/previews.ts`.
- If the feature gets its own route, give the page section `id="page-<name>"`.
- Add that route and selector to `PAGES` in `scripts/smoke_mockup.py`.
- Run `npm run audit:mockup`, review the screenshots in `screenshots/mockup-sync`, and check both languages through the switch. The audit clears its own PNGs before each run, so review only the current pass.

## Removing a feature

Delete its preview fixture and its `PAGES` entry in the same change. `tests/node/mockup_contract.test.cjs` fails when a `MOCK_*` export has no remaining reference, or when a `#page-*` section is missing from the smoke audit, so stale data cannot be left behind silently.

## Checks

- `npm test` covers the Python unit suite with the forced local adapter.
- `node --test tests/node/*.test.cjs` covers the mockup contract plus every fixture module.
- `npm run audit:mockup` opens every `/live` route in headless Chromium, screenshots it, and fails if the page is missing, a fixture selector is absent, or the page calls Supabase or `/api/`.

Browser checks must stay headless in a temporary script and must never attach to the owner's browser.
