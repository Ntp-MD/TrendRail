# Queue per-source detail — Design

## Intent and why

The Recent jobs table shows only one overall progress number. The owner wants to click a job row and expand it to see each source, how long it took or is taking, and a progress bar. The data does not exist today: `jobs` stores only overall `progress/total`, and the backend keeps current-source state in memory (`backend/runtime.py:168`), which is lost when the job ends.

## Decisions

- Persist a real per-source record in the existing `jobs.payload` JSONB column. No new table or column.
- Shape: `payload.perSource` is an array of `{ source, status, startedAt, finishedAt, done, total, items, error }`. `status` is `queued | running | done | error | skipped`.
- The worker includes `job_id` in its request body so the backend can patch the owning job.
- The backend updates `payload.perSource` as each source starts and finishes, using its existing service-role DB client.
- Jobs created before this change have no `perSource`; the expanded panel says so honestly instead of inventing numbers.
- The table becomes a client component with one expandable detail row per job. Clicking the job id or a chevron toggles it.
- Each source row shows status, elapsed time (live ticking while running), and a bar: `done/total` when the source reports it, otherwise 0% while running and 100% when done/skipped.

## Goals

- A queued or running job shows which source is active and elapsed time.
- A finished job shows each source's duration and outcome.
- Works in mockup with fixtures and in both languages.

## Non-goals

- No new dependency, table, column, scheduler, or auth change.
- No change to cancel/discard behavior, job status values, or the global progress column.
- No change to the item freshness design, which is paused.

## Constraints

- main, single working tree; no worktrees.
- Fail closed on workspace/identity when patching or reading job data.
- Never write secrets or cookies into job payload; only source ids, counts, timestamps and short error text.
- Thai source copy with English mappings; no new dependency.
- Verify with Python and Node fixtures, typechecks, and a two-language headless browser check.

## Approach

- Add `per_source` tracking to the backend fetch loop and a small DB patch helper; send `job_id` from `apps/worker/src/job-runner.ts`.
- Extend `RecentJob` and `listRecentJobs` to carry `payload`.
- Replace the static Recent jobs table with a client component that renders an expandable detail row.
- Add scoped CSS using existing tokens and i18n copy for the new labels.
