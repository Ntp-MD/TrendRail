# Deploy (Vercel + local worker)

## Vercel environments

| Variant | Vercel project | URL | Data | Writes |
|---|---|---|---|---|
| `mockup` | `trendrail-mockup` | `https://trendrail-mockup.vercel.app` | Fixtures only, no Supabase env | No |
| `prod` | `trendrail` | staging `https://trendrail.prod.vercel.app` → production `https://trendrail.vercel.app` | Supabase, workspace-scoped | Yes |
| `live` | `trendrail-live` | `https://trendrail-live.vercel.app` | Retired: `/retired` notice only | No |

All three projects use root directory `apps/web`, framework Next.js, and deployment protection off.

### Environment separation for demos

| Environment | Use it for | Data source | Auth | Writes |
|---|---|---|---|---|
| `mockup` | presentations, screenshots, UX review | static fixtures in `apps/web/lib/mock/` | none | none |
| `prod` | owner/client operations | Supabase service role | Supabase Auth (password / Google) | yes |
| `live` | retired landing/redirect | none | none | none |

Ship features to staging first and update the production domain once verified.

- Demo on `https://trendrail-mockup.vercel.app` only. Never seed demo rows into prod or live.
- The mockup project must have no Supabase env and no service key. It serves `/` plus
  `/live/*` from fixtures (no login); `/api`, `/share/*` and `/join/*` redirect to `/`.
- Prod and live are separate Vercel projects; the live project no longer serves data or shares.
- Keep the environment label visible: mockup shows `MOCKUP`, prod root is a mock preview and
  labels the real app at `/live`.

- `APP_VARIANT` selects behavior: `mockup` → `/` plus `/live/*` from fixtures (no login;
  `/api`, `/share/*`, `/join/*` redirect to `/`); `live` → `/retired` for every path except
  `/retired` and `/api/health` when `LIVE_RETIRED=1`; `prod` → full app (default when unset).
- **mockup** has only `APP_VARIANT=mockup`; it must not receive Supabase keys.
- **prod** has `APP_VARIANT=prod` for Production and `APP_VARIANT=live` for Preview, so preview deployments are read-only. Supabase env is available to Production + Preview.
- **live** has `APP_VARIANT=live` and `LIVE_RETIRED=1`; no service role key. Its `/api/health`
  must stay `200` for the health check. `LIVE_READ_ANON` + `live_*` views are kept only for rollback.

### Project env

| Project | `APP_VARIANT` | Supabase env |
|---|---|---|
| `trendrail-mockup` | `mockup` | none |
| `trendrail` | `prod` (Production), `live` (Preview) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_USER_ID`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `WORKSPACES_ENABLED=1` |
| `trendrail-live` | `live` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `LIVE_RETIRED=1`; `LIVE_READ_ANON` / legacy views are rollback-only |

Vercel cannot run Playwright or the Python collectors; Search Now uses the local worker (prod only).

Local `/live` mirrors prod only when the flag is on: add `APP_VARIANT=prod` and
`WORKSPACES_ENABLED=1` to `apps/web/.env.local` (ignored). Without the flag
`workspacesEnabled()` returns false and the workspace switcher/onboarding stay hidden even
though the code is current.

Run prod and mockup side by side on separate ports so the two never get mixed up
(`next dev`/`next start` both respect `PORT`; `APP_VARIANT` selects the data source):

```bash
# localhost prod — real Supabase data, login required (APP_VARIANT=prod in .env.local)
npm run dev -w apps/web                       # http://localhost:3000

# localhost mock — fixture data, no login (override the variant + port per shell)
$env:APP_VARIANT = "mockup"; $env:PORT = "3001"; npm run dev -w apps/web   # http://localhost:3001
```
- Legacy redirects: `/dashboard-live.html`, `/dashboard.html`, `/app/dashboard.html` → 307 `/live`.
- GitHub Pages is disabled. The old static app stays under `legacy/` for the Python server.

Deploy from the repo root (project root is `apps/web`):

```bash
vercel deploy --project trendrail-mockup --prod
vercel deploy --project trendrail --prod
vercel deploy --project trendrail-live --prod   # rollback-only while LIVE_RETIRED=1
```

## Workspaces (applied 2026-11-15)

Applied in filename order: `20261115000000_workspaces.sql`, `20261115000100_workspace_shares.sql`,
then `20261115000200_invite_auth.sql`. `scripts/verify_workspaces.py --strict` passes; prod runs
`WORKSPACES_ENABLED=1`; `trendrail-live` runs `LIVE_RETIRED=1`. The pre-workspace backup is
`data/backups/backup-20261115T100645Z` (9/9 checksums verified; keep a copy off-machine).
Migration order is append-only; never edit an applied file.

- Writes go to the active workspace; `/share/[token]` is the client surface and replaces the
  retired public `live` bucket and `/live/summary`.
- Rollback: preferred path is restore the pre-apply backup, redeploy the previous prod build,
  set `WORKSPACES_ENABLED=0`, restart workers. After multi-workspace data exists, the old
  single-owner build would read across workspaces, so restore the backup instead.
  `LIVE_RETIRED=0` reopens the live project independently (rollback only).
- Backup before any re-apply: `python scripts/backup_supabase.py` (writes ignored
  `data/backups/backup-<UTC>/`). Restore drills use a scratch project.

## Client share links (prod)

Client sharing is served by prod at `GET /share/[token]` (server-rendered, public, `noindex`)
and resolved server-side from `public.workspace_shares`; the `live` project never gets the
service role key. Links are revocable, expire in 3/7/15/30 days, optionally scope keywords,
and allow or block CSV download (`GET /api/share/[token]/export` returns 404 for
invalid/expired/revoked tokens and 403 when downloads are off). Create/revoke them under
Settings → Client share links (`sharing.manage`). Tokens are stored hashed; invalid/expired/
revoked links render a "link unavailable" notice. Rate limiting/passcodes are not implemented;
rely on unguessable tokens plus revocation.

The retired live project (`LIVE_RETIRED=1`) redirects `/`, `/live`, `/share/*` and `/join/*` to
`/retired`, while `/api/health` stays `200`. `LIVE_READ_ANON`, `live_items` /
`live_source_status`, `/live/summary` and `LIVE_CLIENT_*` are rollback-only and are not part of
the current public surface; remove the env vars only after the old client summary links are
gone.

## Prod auth

Only `prod` requires login; `mockup` is fixtures-only and `live` is retired. Access is
workspace membership: the platform owner (`SUPABASE_USER_ID`) always passes; every other
account needs an active membership in a non-archived workspace (`WORKSPACES_ENABLED=1`).
A missing `SUPABASE_USER_ID` fails closed (`503`).

- **Sign-in:** email + password or Google. Magic-link **login** is disabled; Supabase magic
  links are used only to verify an account invite, and password recovery uses "Forgot
  password?" on `/login`.
- **Password recovery:** `/login` → Forgot password? → reset email →
  `/auth/callback?next=/live/settings` → set a new password in Settings. The link must be
  opened in the browser that requested it (PKCE); otherwise request it again.
- **Account creation is invite-only:** only the platform owner can generate account invites
  (Settings → Account invites). A link is open and single-use: the first email submitted binds
  it, Supabase emails that address a verification link, then `/join/<token>/complete` checks
  the verified session email, asks for a password (min 8) and provisions one empty personal
  workspace. An account that already owns a workspace cannot claim a second personal one.
  Pending account invites are listed in the same Settings card and can be revoked there.
- **Workspace members:** existing accounts are invited with a workspace invite (owner or
  `members.manage`); acceptance enforces the 2 shared-workspace cap and pending invites do not
  consume a slot. `ALLOW_INVITED_USERS` / `INVITED_EMAILS` are legacy, no longer the member
  gate, and should not be set on prod.

### Supabase Auth requirements (owner)

Set these in Supabase → Authentication (not Vercel env):

1. **Allow new users to sign up must be ON** — `/join` uses
   `signInWithOtp({ shouldCreateUser: true })`. Access is still gated by workspace membership.
2. Configure SMTP with a real provider; the built-in Supabase sender is rate-limited to a few
   messages per hour. Invite verification and password-reset emails come from this provider.
3. Allow redirect URLs: `https://trendrail.vercel.app/auth/callback*` (invite verification and
   password reset both land there). Keep `NEXT_PUBLIC_SITE_URL` set to the prod origin so
   links are absolute.
4. Keep the Magic Link / Confirm signup / Reset password templates and sender consistent.
   The emailed link must be opened in the **same browser that requested it** (PKCE code
   verifier cookie); opening it elsewhere shows "invalid or expired" — resend from
   `/join/<token>` or `/login` (links stay bound to the same email/account).
5. Set the owner password in Settings before signing out; until then the owner account relies
   on the current session, Google, or a reset.
6. If Google is configured, set up the OAuth client in Supabase. A new Google identity has no
   access until it is a workspace member; the owner can always use a password reset.

Test owner login, one disposable account invite end-to-end (including from another browser),
and a workspace invite with a second account. Never use `NEXT_PUBLIC_` for secrets.

### Demo link

The prod login shows a “ดูเดโม (mockup)” button. It links to `NEXT_PUBLIC_MOCKUP_URL`
(default `https://trendrail-mockup.vercel.app`) and opens the static mockup — no auth,
no Supabase, and no production data. There is no auth bypass.

## Local Python API + legacy UI

```bash
python backend/server.py     # 127.0.0.1:8000
```

| Path | Source |
|---|---|
| `/` | `legacy/index.html` |
| `/live/` | `legacy/live/index.html` |
| `/assets/` | `legacy/assets/` |

Old links `/dashboard-live.html` and `/app/dashboard.html` redirect to `/live/`.

The legacy static UI is local/owner-only. Its API calls carry no `X-TrendRail-Workspace`
header, so they read the legacy owner scope, not the multi-tenant data; use the prod Next app
for workspace data. Writes from that path need a workspace id and will fail `NOT NULL` checks
now that `workspace_id` is required on data tables.

## Self-host the Python API (optional)

Host `backend/server.py` on Fly.io, a VPS, or a tunnel only with authentication in front of it:
the API has no user auth and the service role reaches every workspace's rows. The process needs
Chromium for TikTok / FB Ads / TikTok Ads; YouTube + GNews only need stdlib HTTP.

**Accepted risk (owner, 2026-11-16):** the destructive routes (`POST /api/clear-all`,
`/api/clear`, `/api/prune`, `DELETE /api/trash`, `/api/items`, `/api/profiles`) stay
unauthenticated and without a CSRF guard **while** the API binds `127.0.0.1` only
(`runtime.HOST`); workspace scope comes from the client `X-TrendRail-Workspace` header. Do not
expose or tunnel the API. Revisit this acceptance only if remote access is needed — then add a
shared token on mutating routes, an `Origin` check, or server-side membership verification.

```bash
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<server only>
SUPABASE_USER_ID=<auth user uuid>
SUPABASE_STRICT=1
ALLOW_ORIGIN=https://<allowed-origin>
```

`HOST=0.0.0.0` and `$PORT` are supported by `backend/server.py` for local/container runs. Keep
`ALLOW_ORIGIN` narrow; never `*`. The filesystem is ephemeral: Supabase is the data store,
and TikTok/Facebook sessions need a persistent disk or public mode.

The old Render service (`social-tracker-api`) is gone — removed from the Render workspace
(verified 2026-11-16) and `Dockerfile`/`render.yaml` deleted, so the no-auth public API can no
longer be deployed. The Python API now runs locally only (`127.0.0.1`).

## Local workers

The UI writes `jobs` rows; two local workers claim them by kind.

1. `supabase/migrations/20261111000000_jobs.sql` is applied (jobs table exists).
2. `python -m backend.collectors.worker` — owns `collect` jobs and runs the collector
   in-process (no local HTTP hop); writes only when `COLLECTOR_WRITE_ENABLED=1`.
   It scopes each claimed job by `jobs.workspace_id`. `--once` runs a single poll for a smoke
   check.
3. `python backend/server.py` — API on `127.0.0.1:8000`; needed by the legacy fetch/refresh
   worker. It scopes a request from the `X-TrendRail-Workspace` header; the TS worker sends it.
4. `npm run build -w apps/worker`, then
   `node --env-file=.env.local apps/worker/dist/index.js` — handles manual `fetch` and
   `refresh_views` jobs only; it never claims `collect` jobs or creates jobs on a timer.
   Collections are **manual-only** (owner decision 2026-11-14): no auto search, no auto
   collect.

Rebuild and restart both local workers after pulling backend/worker changes; otherwise old
in-memory code keeps writing without the workspace header. If a worker is offline its jobs stay
`queued` and the UI says so. TikTok / FB Ads / TikTok Ads also need a logged-in session:
`python backend/pw_login.py <platform>`.

## Collector persistence

The collector framework and schema are installed (collector migrations applied 2026-11-12/13).
Enabled keyword connectors: `gnews_search` (Google News RSS, live) and `gdelt_doc` (approved,
currently throttled by the provider); other connectors stay disabled.
`COLLECTOR_WRITE_ENABLED` stays 0 until a dry-run sample is reviewed; set it to 1 only then.
`COLLECT_CONNECTORS` (comma-separated registry ids, default `gnews_search`) drives the
Settings **Collect** button; nothing runs on a timer. Records, keyword items,
links and state upsert by stable keys; rejected records are never stored. See
`backend/collectors/`.

`20261114000000_items_lineage.sql` was applied on 2026-11-14: `items.keyword_key` is
generated for every row and collector writes fill `items.record_id`. After restoring old
data, run `python scripts/backfill_record_ids.py` to relink rows that predate it. The
workspace migration added the enforced `(workspace_id, keyword, canonical_url)` unique
constraint; the legacy case-insensitive `(user_id, keyword_key, canonical_url)` index stays
disabled (the `Nvidia`/`nvidia` decision applies only to legacy rows).

## Backups and retention

- Supabase is the source of truth. Check Dashboard → Database → Backups for the plan's
  retention window, and take a manual export before schema changes.
- Logical backup: `python scripts/backup_supabase.py` writes every app table as paginated
  JSON plus `manifest.json` (row counts, bytes, sha256) under the ignored
  `data/backups/backup-<UTC>/`. It is a PostgREST export — rows only; schema comes from
  `supabase/migrations` and Storage objects are not included. First run 2026-11-14:
  337 items, 13 collector records, 13 links, 18 keyword-stats rows. Never commit the output.
- Exports: `GET /api/export` on the Python API, or All Items → Export CSV in prod.
- Active and archived items are kept until deleted. Trash auto-purges after 7 days
  (`TRASH_RETENTION_DAYS`); "Delete forever" is immediate and unrecoverable.
- `jobs` rows stay for audit until manually cleaned; `source_status` keeps one row per source.
- Workspace rollout backup: `data/backups/backup-20261115T100645Z` (9/9 checksums verified)
  taken before the workspace migrations; keep a copy off-machine. Take a fresh backup before
  any migration re-apply; keep the previous prod deployment ID ready for rollback.
- Restore drill quarterly: restore a backup into a scratch project, then run
  `scripts/check_health.py`, `python scripts/verify_workspaces.py --strict`, and the read-only
  E2E tests against it.

## Mock

`legacy/index.html` is static sample data and needs no backend. The live legacy page is
`legacy/live/index.html`; both load CSS from `legacy/assets/css/`.
