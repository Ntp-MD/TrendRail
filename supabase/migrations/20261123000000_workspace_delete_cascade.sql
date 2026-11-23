-- Permanent workspace deletes rely on the database to remove every scoped row.
-- The eight workspace_id foreign keys were added with ON DELETE RESTRICT in
-- 20261115000000_workspaces.sql. Changing them to ON DELETE CASCADE keeps
-- referential integrity in one place: a single DELETE on workspaces removes all
-- child rows, and a future workspace-scoped table cannot be forgotten by callers.
-- Constraint-only change: no columns are dropped or recreated, nullability stays.

alter table public.items drop constraint if exists items_workspace_id_fkey;
alter table public.items add constraint items_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.profiles drop constraint if exists profiles_workspace_id_fkey;
alter table public.profiles add constraint profiles_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.keyword_stats drop constraint if exists keyword_stats_workspace_id_fkey;
alter table public.keyword_stats add constraint keyword_stats_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.source_status drop constraint if exists source_status_workspace_id_fkey;
alter table public.source_status add constraint source_status_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.collector_records drop constraint if exists collector_records_workspace_id_fkey;
alter table public.collector_records add constraint collector_records_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.collector_item_links drop constraint if exists collector_item_links_workspace_id_fkey;
alter table public.collector_item_links add constraint collector_item_links_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.collector_state drop constraint if exists collector_state_workspace_id_fkey;
alter table public.collector_state add constraint collector_state_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;

alter table public.jobs drop constraint if exists jobs_workspace_id_fkey;
alter table public.jobs add constraint jobs_workspace_id_fkey foreign key (workspace_id) references public.workspaces (id) on delete cascade;
