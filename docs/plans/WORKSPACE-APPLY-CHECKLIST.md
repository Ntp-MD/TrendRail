# Workspace multi-tenant — apply / go-live checklist

**Applied 2026-11-15** (owner-approved window). Record:

- Backup: `data/backups/backup-20261115T100645Z` — 9/9 checksums verified.
- Preflight: 1 auth owner; all `user_id`s valid; 0 duplicate item keys.
- Migrations: `20261115000000_workspaces.sql` then `20261115000100_workspace_shares.sql`
  applied through the Supabase Management API; `scripts/verify_workspaces.py --strict` passes.
- Prod: `WORKSPACES_ENABLED=1`; deployment `trendrail-g0q5bu7pj-ntpsrms-projects.vercel.app`
  aliased to `https://trendrail.vercel.app`.
- Live: `LIVE_RETIRED=1`; `/`, `/live`, `/share/*` redirect to `/retired`, `/api/health` 200.
- Deployed smoke: owner login + scoped dashboard (357 items), workspace create/isolation +
  3/3 limit message, public share page + CSV + revoke, account signup → `/welcome`, workspace
  invite acceptance as viewer; disposable accounts/rows cleaned up.
- Still open: backend API per-request workspace scope for legacy fetch/refresh; optional
  email delivery; share-link rate limiting; storage path migration. Use this checklist again
  for future re-applies only after a fresh backup.

The rest of this file remains the runbook for a future re-apply.

## A. Preconditions (owner + engineer)

- [ ] Owner approval recorded for: Supabase migration, `WORKSPACES_ENABLED=1`, prod deploy,
      and (later) `LIVE_RETIRED=1`.
- [ ] Fresh backup created and verified:
      `python scripts/backup_supabase.py` → `data/backups/<stamp>/manifest.json`, row counts
      and checksums match Supabase. Store the backup outside the machine as well.
- [ ] Rehearse on a staging/clone project first: apply `20261115000000_workspaces.sql` then
      `20261115000100_workspace_shares.sql`, run `scripts/verify_workspaces.py --strict`,
      deploy the matching web build, repeat section D.
- [ ] No deploy is in progress; CI on `main` is green.
- [ ] Stop the legacy worker and Python collector worker (no job writes during the apply).
- [ ] Keep the previous prod deployment ID ready for rollback.

## B. Preflight queries (before apply)

Run in the Supabase SQL editor and keep the output with the backup:

```sql
-- every data owner must exist in auth.users (the new FKs will fail otherwise)
select distinct user_id from public.items
except select id from auth.users;

select distinct user_id from public.jobs
except select id from auth.users;

-- duplicates the new workspace unique keys would reject (expect zero)
select workspace_id, keyword, canonical_url, count(*)
from public.items group by 1, 2, 3 having count(*) > 1;

-- existing row counts for the backfill comparison
select 'items' t, count(*) from public.items
union all select 'profiles', count(*) from public.profiles
union all select 'jobs', count(*) from public.jobs
union all select 'collector_records', count(*) from public.collector_records;
```

## C. Apply

1. Stop workers; confirm no `jobs` row is `running`.
2. Apply migrations in filename order:
   `20261115000000_workspaces.sql`, then `20261115000100_workspace_shares.sql`.
3. Run the post-checks in the migration footer plus `python scripts/verify_workspaces.py
   --strict`. Expected: no missing tables, no null `workspace_id`, exactly one owner per
   workspace, no owner >3 active workspaces, no account >2 shared workspaces, only sha256
   token hashes, no owner-only permission in a custom role.
4. Confirm one default workspace per prior owner and role seeding (`admin/editor/viewer`).
5. Set production env: `WORKSPACES_ENABLED=1`. Keep `LIVE_RETIRED=0` until section E.
6. Deploy the current `main` build to `trendrail` (prod). The deploy and migration must be in
   the same window: the new code writes `workspace_id`, the old code does not.
7. Start the Python collector worker and legacy worker again; verify `jobs` claim/complete.

## D. Post-deploy smoke (two accounts)

Use the platform owner plus one invited test account (create it through `/join/[token]`).

- [ ] Owner login → workspace switcher lists only their memberships; default workspace shows
      the same item count as before the migration.
- [ ] Create a second workspace → count becomes 2/3 owned; create a third; the fourth is
      blocked with the 3/3 message. Archive one → slot frees and the workspace disappears from
      the switcher; restore → succeeds only when a slot is free.
- [ ] Invite the test account (role editor) → `/live/join/[token]` accepts → the account sees
      only that workspace. It cannot see the owner's other workspace.
- [ ] Cross-tenant checks: test account cannot read/update the owner's other workspace items
      (RLS and the app both fail closed), and cannot open another workspace by cookie guessing
      (cookie is validated against membership).
- [ ] Editor can create/edit/archive items; viewer cannot write. Export requires
      `exports.run`; settings/roles/custom-role management is owner-only.
- [ ] Invite a second account → 2/2 shared; a third workspace invite acceptance is rejected
      with the 2/2 message.
- [ ] Owner creates a client share link (3/7/15/30 days, keyword scope, downloads off) →
      `/share/[token]` renders only that scope without login; revoke → 404-like notice;
      expiry in the past → notice. Enable downloads → `/api/share/[token]/export` returns CSV.
- [ ] Public routes: `/join/[token]` works in prod without a session; `/share/[token]` is
      public; both redirect/block on live/mockup; no service-role key is exposed client-side.
- [ ] Account limits enforced under concurrency: two parallel "create workspace" clicks still
      produce at most 3 owned.
- [ ] Logs: no server errors, no cross-workspace query warnings; share view counter increases.

## E. Retire the live project (after D passes)

1. On `trendrail-live` production env set `LIVE_RETIRED=1`; redeploy.
2. Verify `/` → `/retired`, `/live` → `/retired`, `/share/*` and `/api/share/*` redirect,
   `/api/health` still `200` for the health check.
3. Remove `LIVE_CLIENT_*` env vars only after the old `/live/summary` links have been replaced
   by workspace share links.
4. Keep `trendrail-live` for at least one billing cycle before deleting it.

## F. Rollback

- Before multi-workspace data exists: restore the pre-apply backup, redeploy the previous
  prod build, set `WORKSPACES_ENABLED=0`, restart workers. This is the fastest path.
- After multiple workspaces exist: redeploying the old build would read across workspaces
  (old queries are user-scoped only), so restore the backup instead and announce the lost
  post-backup changes.
- `LIVE_RETIRED` can be flipped back to `0` independently if only the live retiral misbehaves.

## G. Known follow-ups (not blockers for the first workspace deploy)

- Backend API per-request workspace scope for the legacy fetch/refresh path (the Python
  collector worker already scopes per job).
- Optional email delivery for invite links (v1 is manual copy/send).
- Share-link rate limiting / passcode (v1 relies on unguessable tokens and revocation).
- Storage thumbnails remain under the legacy `user_id` path until a workspace-scoped storage
  phase.
- The workspace flag and the migration are still **not applied** as of this document.
