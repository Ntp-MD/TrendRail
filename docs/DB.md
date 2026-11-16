# Database (Supabase)

> **Current mode:** `backend/server.py` uses `backend/db.py` when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `SUPABASE_USER_ID` are set; otherwise it uses local `data/*.json`. The browser never gets the service key. The Next app reads/writes through the service role on the server; access is gated by workspace membership, not by `auth.uid()` RLS from the browser. The Python API scopes each request with `X-TrendRail-Workspace` (see Workspaces below).
>
> Schema is append-only under `supabase/migrations/`. Applied through 2026-11-16: `…_init` → `…_jobs` → `…_live_read_views` → `…_collectors` → `…_collector_sources` → `…_items_lineage` → `20261115000000_workspaces.sql` → `20261115000100_workspace_shares.sql` → `20261115000200_invite_auth.sql` → `20261116000000_items_keyword_key_unique.sql`. Postgres 15, RLS on every table; data-table policies check workspace membership/permission.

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
insert into items (workspace_id, keyword, source, url, canonical_url, title, body, author, channel_url, score, metric, views, published, asset_path)
values (:workspace_id, :keyword, :source, :url, :canonical_url, :title, :body, :author, :channel_url, :score, :metric, :views, :published, :asset_path)
on conflict (workspace_id, keyword, canonical_url) do update
set title = excluded.title, body = excluded.body, author = excluded.author,
    channel_url = excluded.channel_url, score = excluded.score, metric = excluded.metric,
    views = excluded.views, published = excluded.published, asset_path = excluded.asset_path,
    updated_at = now();
```

The legacy owner-mode key `(user_id, keyword, canonical_url)` remains only when no workspace is
set (`backend/db.py` `scope_conflict`). Soft delete instead of moving rows (RLS now authorizes
through workspace membership/permission, not `user_id = auth.uid()`):

```sql
update items set archived_at = now() where workspace_id = :workspace_id and id = :id;  -- archive
update items set deleted_at = now() where workspace_id = :workspace_id and id = :id;   -- trash
update items set archived_at = null where workspace_id = :workspace_id and id = :id;   -- restore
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
| `collector_records` | Canonical provider record; unique `(workspace_id, source, source_item_id)` |
| `collector_item_links` | Record ↔ keyword item link; unique `(record_id, item_id)` |
| `collector_state` | Cursor, health, counters per workspace/connector/scope |
| `source_status` | Last run per source, per workspace |

`supabase/migrations/20261114000000_items_lineage.sql` is applied:

- `items.keyword_key` is a generated column (`btrim` + collapse spaces + `lower`).
  `keyword` stays the display value.
- `items.record_id` references `collector_records(id)`; the collector projection fills it
  on insert and repairs null lineage for linked rows on the next run
  (`python scripts/backfill_record_ids.py` for old rows).
- Identity: `20261116000000_items_keyword_key_unique.sql` is applied. The unique index
  `items_workspace_keyword_key_url_key` enforces `(workspace_id, keyword_key, canonical_url)`,
  so casing/whitespace variants are one row. It is deliberately global (trashed rows keep their
  slot, matching the collector's trash skip).
- Cleanup that preceded it (2026-11-16): logical backup `data/backups/backup-20261116T083849Z`,
  then `scripts/dedupe_items.py --apply` merged the 5 legacy `Nvidia`/`nvidia` pairs (deleted
  rows archived to `data/backups/dedupe-deleted-20261116T083917Z.json`), preflight reported 0
  duplicate groups, index created.
- Writers now upsert on the normalized key: `backend/collectors/store.py` and
  `backend/db.py` pass `user_id,keyword_key,canonical_url` to their workspace-aware conflict
  helper (which swaps in `workspace_id`), and the manual-add form uses
  `workspace_id,keyword_key,canonical_url`. Collector reads already filter by `keyword_key`.

## Notes

- Fetcher (Python `services/sources.py` / Playwright) should use the service role key; the browser client uses anon key and RLS.
- Realtime is off by default; enable it only for `items` if another device must see fetches live.
- Trash purge: `pg_cron` job at the bottom of the migration (commented).
- Owner-mode fallback (`user_id`-only rows) exists only when no workspace is set; all prod data is workspace-scoped.

## Workspaces (applied 2026-11-15)

Migrations applied in order: `20261115000000_workspaces.sql` (workspace tables/backfill/RLS/
limits), `20261115000100_workspace_shares.sql` (client share links), and
`20261115000200_invite_auth.sql` (account-invite email binding/claim columns). Prod runs
`WORKSPACES_ENABLED=1`; `trendrail-live` runs `LIVE_RETIRED=1`.
`python scripts/verify_workspaces.py --strict` passes. The pre-apply backup is
`data/backups/backup-20261115T100645Z` (9/9 checksums); take a fresh backup before any re-apply —
rollback is a restore from that backup, not an SQL down-migration.

Core tables: `workspaces` (single immutable owner, `deleted_at` = archive),
`workspace_roles` (custom roles; owner-only permissions are rejected), `workspace_members`
(one owner row, unique owner index), `workspace_invites`, `account_invites`, and
`workspace_shares`. Every data table (`items`, `profiles`, `keyword_stats`, `source_status`,
`collector_records`, `collector_item_links`, `collector_state`, `jobs`) has a backfilled
`workspace_id NOT NULL`; the legacy `user_id` columns stay for the compatibility window.

- Limits are enforced transactionally in SQL: 3 owned active workspaces and 2 shared
  memberships per account; archive frees the owner slot, restore fails at the cap; pending
  invites do not count. Archive/restore is the only deletion in v1.
- RLS: reads require workspace membership; writes require the matching permission
  (`is_workspace_member` / `has_workspace_permission`). `service_role` keeps worker/server
  access; `account_invites` is service-role-only.
- Account invites: `email` is nullable until the first claimant binds it; `claimed_by` /
  `claimed_at` are set with `used_at` in one conditional update. Tokens are stored as sha256
  hashes; expiry 3/7/15/30 days. Workspace invites share the same token/expiry rules and lock
  to an email only when one is supplied.
- Client sharing uses `workspace_shares`: hashed token, workspace, optional `keyword_scope`,
  `expires_at`, `allow_downloads`, `revoked_at`, view counter. Only the service role reads it;
  prod `/share/[token]` and `/api/share/[token]/export` resolve the token. The old
  `/live/summary` + `LIVE_CLIENT_*` path is retired/rollback-only.
- App support: cookie-selected workspace context, shell switcher plus create, member/role and
  workspace-invite management, account-invite generation/revoke (platform owner only),
  workspace manager (create/archive/restore/leave), and share links. A missing membership
  fails closed. `ALLOW_INVITED_USERS` / `INVITED_EMAILS` are legacy and not the member gate.

Collector/worker scoping is complete: `backend/db.py` keeps the active workspace in a request
`ContextVar` (`workspace_id()/workspace_filter()/scope_conflict()`, legacy owner mode when
unset), `backend/collectors/store.py` scopes rows/filters/upserts, the Python collector worker
applies the claimed job's `workspace_id`, the Python API adopts `X-TrendRail-Workspace` per
request (`parse_request`), and the TS worker forwards the job's `workspace_id` as that header.
The legacy static UI sends no header, so it stays in legacy owner scope — use prod for
workspace data. Thumbnail storage remains under the legacy `user_id` storage path until a
workspace-scoped storage phase.
