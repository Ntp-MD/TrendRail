-- Generated from backend/source_keys.json. Manual entries have no source status.
alter table public.items drop constraint if exists items_source_check;
alter table public.items add constraint items_source_check
  check (source in ('youtube', 'gnews', 'web', 'tiktok', 'facebook', 'fbads', 'ttads', 'gdelt', 'google_trends', 'wikipedia', 'manual'));

alter table public.source_status drop constraint if exists source_status_source_check;
alter table public.source_status add constraint source_status_source_check
  check (source in ('youtube', 'gnews', 'web', 'tiktok', 'facebook', 'fbads', 'ttads', 'gdelt', 'google_trends', 'wikipedia'));
