# Pending work — single queue

Status: open. Only undone work is listed. Delete this file once the item below is closed.

Baseline (working copy): Python 111 OK, Node 76/76, tsc 0, worker typecheck 0, py_compile 0.

| ID | Item | Owner action | Evidence |
|---|---|---|---|
| T7 | Dedupe + unique index | Backup → `python scripts/dedupe_items.py --apply` → apply `supabase/migrations/20261116000000_items_keyword_key_unique.sql` → then assign the agent the conflict-key edits in `backend/collectors/store.py` and `apps/web/app/live/(shell)/items/actions.ts` | Global unique index; preflight fails on duplicate groups; current upserts still use old keys. Already tracked in `docs/README.md` data-hygiene note and `docs/DB.md` |

## Rules

- Agent inspects local files, preserves unrelated uncommitted work, runs only the proof commands for its item, reports exact results.
- Stop on a new critical dependency, failing baseline, unsafe migration, or unresolved decision.
