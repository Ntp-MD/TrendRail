-- Phase 4: Proactive Morning Brief preferences and tiered monetization.
-- One settings row per workspace carrying the plan tier (`free` / `pro` /
-- `agency`), Morning Brief delivery preferences (channel + on/off, flipped
-- by the signed one-click unsubscribe endpoint), the agency white-label
-- brand, the knowledge-file cap, and the daily competitor monitor switch.
-- Access is strictly workspace-scoped: authenticated members may read and
-- update only their own workspace's row via `public.is_workspace_member`,
-- `service_role` gets full access (row creation goes through the backend),
-- and `anon` has no access at all.

set search_path = public, extensions, pg_temp;

create table if not exists public.workspace_tier_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  plan_tier text not null default 'free' check (plan_tier in ('free','pro','agency')),
  morning_brief_enabled boolean not null default true,
  morning_brief_channel text not null default 'email' check (morning_brief_channel in ('email','line','both','off')),
  white_label_brand text,
  max_knowledge_files integer not null default 5,
  daily_competitor_monitor boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.workspace_tier_settings enable row level security;

-- Idempotent policies: create each policy only when it is missing, so this
-- migration is safe to re-run without destroying existing policy state.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'workspace_tier_settings'
      and policyname = 'workspace_tier_settings_select_members'
  ) then
    create policy "workspace_tier_settings_select_members"
      on public.workspace_tier_settings
      for select to authenticated
      using (public.is_workspace_member(workspace_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'workspace_tier_settings'
      and policyname = 'workspace_tier_settings_update_members'
  ) then
    create policy "workspace_tier_settings_update_members"
      on public.workspace_tier_settings
      for update to authenticated
      using (public.is_workspace_member(workspace_id))
      with check (public.is_workspace_member(workspace_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'workspace_tier_settings'
      and policyname = 'workspace_tier_settings_service_role_all'
  ) then
    create policy "workspace_tier_settings_service_role_all"
      on public.workspace_tier_settings
      for all to service_role
      using (true)
      with check (true);
  end if;
end $$;

-- No anon access at all; authenticated members are bounded by the RLS
-- policies above, and service_role (backend routes) gets full access.
revoke all on table public.workspace_tier_settings from public, anon;
grant select, update on public.workspace_tier_settings to authenticated;
grant all on public.workspace_tier_settings to service_role;
