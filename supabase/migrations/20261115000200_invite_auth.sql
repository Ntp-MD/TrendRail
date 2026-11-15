-- Invite-only auth: one open single-use account invite per recipient email.
-- Additive migration; old email-locked invites keep working.

alter table public.account_invites alter column email drop not null;
alter table public.account_invites
  add column if not exists claimed_by uuid references auth.users (id) on delete set null;
alter table public.account_invites
  add column if not exists claimed_at timestamptz;

comment on column public.account_invites.email is
  'Null until the invitee submits their email; bound to the first email that requests a link.';
comment on column public.account_invites.claimed_by is
  'Verified account that consumed the invite (set together with used_at).';
