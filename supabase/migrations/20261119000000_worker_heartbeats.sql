-- Give each worker its own heartbeat row so a fresh ping from one cannot mask the other.
-- Append-only: worker_status already exists with RLS enabled since 20261111000000_jobs.sql.
insert into public.worker_status (id, last_seen, note)
values (1, now(), 'node')
on conflict (id) do update set note = excluded.note;

insert into public.worker_status (id, last_seen, note)
values (2, now(), 'python')
on conflict (id) do update set note = excluded.note;
