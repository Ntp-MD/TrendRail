# Worker liveness spec

## Problem

The Settings screen shows `Worker offline: Last seen 18 Nov 2026, 15:27` while the current date is 19 Nov 2026. The report is correct but weak: it comes from one shared heartbeat row that both the Node worker and the Python collector write to. A fresh ping from either worker hides the other one being down, and a heartbeat only proves the poll loop ticked, not that a job was actually claimed or completed.

## Decision

The owner approved two of the four ideas from the 2026-11-19 review:

- Idea 2: add a job-progress signal so "alive" means the worker actually claimed work, not just that a loop ticked.
- Idea 3: give each worker its own heartbeat row and show them independently, so one worker cannot mask another.

## Non-goals

- No schedulers, timers, or automatic collection. Collection stays manual-only.
- No change to the `worker.online` boolean consumed by the job chip and `canDiscard`.
- No destructive schema change, no edits to applied migrations.
- No service-role key in browser code; no Supabase call from the mockup variant.

## Requirements

- Each worker writes a distinct `worker_status` row: id 1 for Node, id 2 for Python.
- The web app reports liveness per worker, plus an aggregate "any online" boolean for existing callers.
- A job-progress signal reports the newest job in the active workspace that a worker actually started (`started_at` is not null), with id, kind, status, and timestamp.
- `/api/health` reports both workers and the progress signal while keeping the existing `worker.lastSeen` / `worker.stale` shape the CI check reads.
- Settings shows both workers and the last claimed job; mockup shows both offline and no progress without calling Supabase.
- All new UI copy is authored in Thai and translated to English.
- An appended migration adds the second row without touching any applied migration.
