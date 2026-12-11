-- Raily answer snapshot for workspace share links.
-- Additive only: keyword shares keep answer_snapshot null and behave as before.

alter table public.workspace_shares add column if not exists answer_snapshot jsonb;

comment on column public.workspace_shares.answer_snapshot is
  'Optional normalized Raily answer snapshot (question, reply, verified HTTPS sources, createdAt) rendered instead of the keyword dashboard on /share/[token]; null for keyword-only shares.';
