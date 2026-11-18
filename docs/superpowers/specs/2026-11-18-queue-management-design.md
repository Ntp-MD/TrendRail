# Queue management design

## Intent

On 18 November 2026, three `fetch` jobs had been `queued` since 17 November with `attempts=0` and no lease. `worker_status.last_seen` was 14 November: neither local worker had run since then. The Settings jobs table offered Cancel only for `collect` jobs, so the owner could see the stuck rows but could not act on them. The goal is to make every active job actionable and to show when no worker is present, without adding a scheduler.

## Goals

- Cancel any `queued` or `running` job, not just `collect`.
- Discard a job that cannot be processed because no worker has reported recently.
- Show worker health next to the queue so a stale queue is explained.
- Keep workspace scope, permission checks, and fail-closed behavior unchanged.
- Cover both languages and the mockup fixtures.

## Non-goals

- Do not make jobs execute without a worker. Inline Vercel collection stays as it is.
- Do not add a background watchdog or scheduler.
- Do not delete job rows or change the status enum or schema.
- Do not change collector sources or business rules.

## Constraints

Collection is manual-only and workers run locally. Prod is the only writable deployment. All reads and writes stay scoped to the active workspace and require `collect.run`. UI copy must be Thai source strings with English mappings. Mockup must not call Supabase. Markdown stays English with no tables.

## Approaches

- Generalize the existing cooperative control and add worker health display. This is the chosen approach. It reuses `cancel_requested`, the existing server action pattern, and the `last_seen` signal already used by `getJob`. It gives control immediately and adds no process.
- Move `fetch` execution inline on Vercel using `after()`, as Search Now does. This removes worker dependence for standard-library sources, but Playwright sources still need the local worker, and it changes the execution boundary and cost profile. It needs owner approval.
- Add a watchdog that auto-expires stale queued jobs. This conflicts with the manual-only boundary because it introduces a scheduler. It needs owner approval.

## Design

- `lib/job-feedback.ts`: change `canCancel` to allow all job kinds in `queued` or `running`. Add a pure `canDiscard(job, workerOnline, now)` helper: true when the job is `queued` and no worker has been seen within 30 seconds, or when a `running` job's lease has expired. Keep labels for the new states in Thai with English mappings.
- `lib/data/jobs.ts`: extend `listRecentJobs` to return `cancel_requested`, `created_at`, and `lease_until`, and add a small `getQueueHealth()` that reads `worker_status.last_seen` and returns online or offline with the timestamp.
- Settings actions: generalize `cancelJob` and `cancelActiveJob` to all kinds while keeping the existing scope and permission checks. Add `discardJob` that sets `status = cancelled`, `error = stale`, `finished_at = now`, clears the lease, and never deletes the row. Redirect or revalidate as the current actions do.
- Settings jobs table: show Cancel for active jobs and Discard when `canDiscard` is true. Show a banner with worker status and the last seen time. The shell overlay gets the same worker hint.
- Mockup: add fixture rows that exercise cancel and discard controls. Update `tests/node/mockup_contract.test.cjs` expectations if new page sections are added.
- Tests: update `tests/node/job_feedback.test.cjs` for the new permission rules and add coverage for the stale case. Run `npx tsc --noEmit`, `node --test tests/node/*.test.cjs`, `npm run audit:mockup`, and both-language screenshots on `/live/settings`.

## Left to the builder

Implement the files above, keep actions permission-scoped, add the i18n keys, and verify that a stale fetch job can be discarded without a worker running.
