# Database (Supabase)

> **Current mode:** `backend/server.py` uses `backend/db.py` when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `SUPABASE_USER_ID` are set; otherwise it uses local `data/*.json`. The browser never gets the service key. Static `/live` cannot read these tables directly because RLS requires `authenticated` - that needs Supabase Auth + anon key (not implemented yet), or the hosted API.
>
> Schema: `supabase/migrations/20261110000000_init.sql`. Apply it in the Supabase SQL editor (or `supabase db push`). Postgres 15, RLS on every table (`user_id = auth.uid()`).

## Mapping from `data/*.json`

| JSON today | Table | Notes |
|---|---|---|
| `items.json` | `items` | one row per `(keyword, canonical_url)`; `deleted_at is null` |
| `archive.json` | `items` | same row, `archived_at` set |
| `trash.json` | `items` | same row, `deleted_at` set; purge after 7 days |
| `profiles.json` | `profiles` | `keywords` / `sources` stay `text[]` |
| `analysis.json`, `index.json` | `keyword_stats` | derived cache, recompute after each fetch |
| `sources.json` | `source_status` | last result per source |
| thumbnails in `assets/` | Storage bucket `thumbnails` | path `<user_id>/<file>.jpg` stored in `items.asset_path` |

Dropped on purpose: `created` (empty string in old data; use `published` / `created_at`), and localStorage-only data (history, page, theme).

## Dedup / upsert

```sql
insert into items (keyword, source, url, canonical_url, title, body, author, channel_url, score, metric, views, published, asset_path)
values (:keyword, :source, :url, :canonical_url, :title, :body, :author, :channel_url, :score, :metric, :views, :published, :asset_path)
on conflict (user_id, keyword, canonical_url) do update
set title = excluded.title, body = excluded.body, author = excluded.author,
    channel_url = excluded.channel_url, score = excluded.score, metric = excluded.metric,
    views = excluded.views, published = excluded.published, asset_path = excluded.asset_path,
    updated_at = now();
```

Soft delete instead of moving rows:

```sql
update items set archived_at = now() where user_id = auth.uid() and id = :id;  -- archive
update items set deleted_at = now() where user_id = auth.uid() and id = :id;   -- trash
update items set archived_at = null where id = :id;                             -- restore
```

## Queries the dashboard needs

```sql
-- All items / archive / trash for a keyword, sorted
select * from items
where keyword = :q and archived_at is null and deleted_at is null
order by score desc;

-- Counts per keyword (replaces by_source math)
select * from v_keyword_totals where keyword = :q;

-- Text filter without a Thai tokenizer
select id, title from items
where title ilike '%' || :q || '%' or body ilike '%' || :q || '%';
```

`pg_trgm` gives `ilike` a GIN index on `title`. Postgres full-text search has no Thai dictionary, so do not use `to_tsvector` for Thai.

## Wiring the app

`backend/db.py` is a PostgREST adapter. Set in `.env.local`:

```
SUPABASE_URL=https://ajjjaqjlxutuqigthisy.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...   # server only
SUPABASE_USER_ID=<auth user uuid>
```

With all three set, the Python entrypoint (`backend/server.py` → `backend/api/` +
`backend/services/`) reads/writes Supabase instead of `data/*.json`; with any missing it
keeps the JSON files (safe fallback). Import the old data once:

```
python scripts/import_to_supabase.py --dry-run
python scripts/import_to_supabase.py              # or --create-user you@example.com --password '...'
```

Thumbnails are copied to `storage://thumbnails/<user_id>/<file>.jpg`; `items.asset_path` keeps the existing `assets/<file>.jpg` value so the local page keeps working. In DB mode `GET /assets/<file>.jpg` is proxied from the bucket (local `legacy/assets/` is only a fallback when `SUPABASE_STRICT=0`), and every new fetch uploads its thumbnail.

`SUPABASE_STRICT=1` (default): a Supabase error raises and the request fails loudly instead of writing local JSON. Set `0` only for a planned offline run.

## Collector tables and item lineage (applied 2026-11-14)

The collector framework writes canonical rows first, then the `items` projection:

| Table | Role |
|---|---|
| `collector_records` | Canonical provider record; unique `(user_id, source, source_item_id)` |
| `collector_item_links` | Record ↔ keyword item link; unique `(record_id, item_id)` |
| `collector_state` | Cursor, health, counters per owner/connector/scope |
| `source_status` | Last run per source (owner + public live view) |

`supabase/migrations/20261114000000_items_lineage.sql` is applied:

- `items.keyword_key` is a generated column (`btrim` + collapse spaces + `lower`).
  `keyword` stays the display value.
- `items.record_id` references `collector_records(id)`; the collector projection fills it
  on insert and repairs null lineage for linked rows on the next run
  (`python scripts/backfill_record_ids.py` for old rows).
- The unique `(user_id, keyword_key, canonical_url)` index is still disabled: five legacy
  pairs use `Nvidia` and `nvidia` for the same URL and need a data decision first.

## Notes

- Fetcher (Python `services/sources.py` / Playwright) should use the service role key; the browser client uses anon key and RLS.
- Realtime is off by default; enable it only for `items` if another device must see fetches live.
- Trash purge: `pg_cron` job at the bottom of the migration (commented).
- Local single-user mode: `user_id` defaults to `auth.uid()`, so no code change is needed once auth is added.

## Workspaces (draft migration, not applied)

`supabase/migrations/20261115000000_workspaces.sql` is **review-ready but not applied**. It
adds `workspaces`, `workspace_roles`, `workspace_members`, `workspace_invites`, and
`account_invites`; adds a backfilled `workspace_id` to `items`, `profiles`, `keyword_stats`,
`source_status`, `collector_records`, `collector_item_links`, `collector_state`, and `jobs`;
rewrites RLS to membership/permission policies; and enforces the 3-owned / 2-shared account
limits plus single-owner triggers.

Apply it only with a fresh backup and a matching Phase 2 app deploy. The legacy `user_id`
columns stay for a compatibility window, but these writers must change in the same release:

- `items` upsert conflict target becomes `(workspace_id, keyword, canonical_url)`.
- `profiles`, `keyword_stats`, `source_status`, collector tables and `jobs` writes must set
  `workspace_id` explicitly (service role does not call `auth.uid()`).
- The legacy `v_keyword_totals` and global `live_*` views are unchanged; use
  `v_workspace_keyword_totals` and Phase 5 share links instead.
- Thumbnail storage remains under the old `user_id` path until a later workspace-scoped
  storage phase.

Preflight/post-check SQL is at the bottom of the migration; the rollback is a restore from the
pre-apply backup.

Application support is behind `WORKSPACES_ENABLED=1` (prod only, default `0`). When enabled,
reads are scoped to the cookie-selected workspace, the shell shows a workspace switcher, a
missing membership fails closed instead of reading all rows, invited accounts pass the proxy
only with an active membership, and item/profile writes include `workspace_id` with
permission checks. Settings now includes member/role management, workspace-invite and account-invite link
generation (`/live/join/[token]` and `/join/[token]`; account signup lands on `/welcome`
until a workspace invite is accepted), plus a workspace manager: create (3 owned cap),
archive (frees the slot) and restore. Tokens are stored hashed, email-locked,
expire in 3/7/15/30 days and are single-use. Client sharing uses `public.workspace_shares` (draft migration
`20261115000100_workspace_shares.sql`): hashed token, workspace, optional `keyword_scope`,
`expires_at`, `allow_downloads`, revoke/view counters. Only the service role reads it; the
prod `/share/[token]` + `/api/share/[token]/export` routes resolve the token. `LIVE_RETIRED=1`
turns the live project into the `/retired` notice after share links go live.

Collector/worker `workspace_id` scoping is partially in:
`backend/db.py` exposes `workspace_id()/workspace_filter()/scope_conflict()` (legacy mode when
unset), `backend/collectors/store.py` scopes rows/filters/upserts, the Python collector worker
sets the scope from the claimed job, and the legacy TS worker forwards `workspace_id` to the
local API. The backend API must still adopt the scope per request before enabling fetch/refresh
under workspaces. Keep the flag `0` until the migration and that code land.
