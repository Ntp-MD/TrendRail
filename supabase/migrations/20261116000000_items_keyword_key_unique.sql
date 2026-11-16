-- One-time guard: one row per (workspace, normalized keyword, canonical URL).
--
-- Apply only after `python scripts/dedupe_items.py` reports no surplus rows and a fresh
-- backup exists (`python scripts/backup_supabase.py`). The preflight below fails loudly
-- instead of creating a partial index.
--
-- Why: `keyword` keeps the display casing ("Nvidia" vs "nvidia"), and the current unique
-- constraint (workspace_id, keyword, canonical_url) treats those as different rows. The
-- generated `keyword_key` column (btrim + collapse spaces + lower, see
-- 20261114000000_items_lineage.sql) is the stable identity.
--
-- After this is applied and deployed clean:
--   1. switch `backend/collectors/store.py` item upserts to on_conflict
--      (workspace_id, keyword_key, canonical_url) and keep the `keyword_key` read filters it
--      already uses, so a re-collect under different casing updates the existing row;
--   2. switch `apps/web/app/live/(shell)/items/actions.ts` manual-add onConflict to the same
--      columns.

do $$
declare
  duplicate_groups integer;
begin
  select count(*) into duplicate_groups
  from (
    select workspace_id, keyword_key, canonical_url
    from public.items
    group by workspace_id, keyword_key, canonical_url
    having count(*) > 1
  ) duplicates;

  if duplicate_groups > 0 then
    raise exception
      'items still has % duplicate (workspace_id, keyword_key, canonical_url) groups; run scripts/dedupe_items.py first',
      duplicate_groups;
  end if;
end $$;

create unique index if not exists items_workspace_keyword_key_url_key
  on public.items (workspace_id, keyword_key, canonical_url);

-- Scope is deliberately GLOBAL (no `where deleted_at is null`): a trashed row keeps holding
-- its (workspace, keyword_key, url) slot. This matches the collector, which intentionally
-- skips urls already in trash (`store.py` `trashed` set) instead of re-inserting them, and it
-- means restoring from trash can never produce two active rows with the same identity. Do not
-- make the index partial without also changing that collector skip.
