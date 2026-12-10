-- Phase 1.1: Central zero-auth ingestion.
-- `source_registry` tracks each zero-auth feed and its true health (HTTP status kept
-- separate from last-new-item time); `raw_signals` is the short-lived staging table
-- (14-day TTL) future consensus phases read from. Service-role only: RLS is enabled
-- with no public policies, and pruning is a service-role-only security-definer RPC.

create table if not exists public.source_registry (
  source_key text primary key,
  name text not null,
  lane text not null check (lane in ('fast', 'media', 'global', 'authority')),
  parser_kind text not null check (
    parser_kind in ('google_trends_rss', 'wikipedia_pageviews', 'rss', 'atom')
  ),
  source_domain text not null,
  source_tier integer not null check (source_tier in (1, 2, 3)),
  feed_url text not null,
  enabled boolean not null default true,
  sla_hours integer not null default 24 check (sla_hours > 0),
  stale_after_hours integer not null default 24 check (stale_after_hours > 0),
  etag text,
  last_modified text,
  health_status text not null default 'unknown'
    check (health_status in ('unknown', 'ok', 'stale', 'error')),
  last_checked_at timestamptz,
  last_http_status integer,
  last_new_item_at timestamptz,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.source_registry (
  source_key, name, lane, parser_kind, source_domain, source_tier, feed_url, sla_hours
) values
  -- Fast lane
  ('google_trends_th', 'Google Trends TH', 'fast', 'google_trends_rss', 'trends.google.com', 1,
    'https://trends.google.com/trending/rss?geo=TH', 4),
  ('wikipedia_th', 'Wikipedia TH', 'fast', 'wikipedia_pageviews', 'wikimedia.org', 1,
    'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/{YYYY}/{MM}/{DD}', 24),
  ('gnews_th_marketing', 'Google News TH Marketing', 'fast', 'rss', 'news.google.com', 2,
    'https://news.google.com/rss/search?q=%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%95%E0%B8%A5%E0%B8%B2%E0%B8%94+OR+%E0%B8%98%E0%B8%B8%E0%B8%A3%E0%B8%81%E0%B8%B4%E0%B8%88+OR+%E0%B8%AD%E0%B8%B5%E0%B8%84%E0%B8%AD%E0%B8%A1%E0%B9%80%E0%B8%A1%E0%B8%B4%E0%B8%A3%E0%B9%8C%E0%B8%8B&hl=th&gl=TH&ceid=TH:th', 4),
  ('gnews_th_pantip', 'Google News TH Pantip', 'fast', 'rss', 'news.google.com', 3,
    'https://news.google.com/rss/search?q=site:pantip.com+%E0%B8%A3%E0%B8%B5%E0%B8%A7%E0%B8%B4%E0%B8%A7+OR+%E0%B8%8B%E0%B8%B7%E0%B9%89%E0%B8%AD+OR+%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%AA%E0%B8%9A%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%93%E0%B9%8C&hl=th&gl=TH&ceid=TH:th', 4),
  -- Media lane
  ('brandbuffet', 'Brand Buffet', 'media', 'rss', 'brandbuffet.in.th', 1,
    'https://www.brandbuffet.in.th/feed/', 12),
  ('brandinside', 'Brand Inside', 'media', 'rss', 'brandinside.asia', 1,
    'https://brandinside.asia/feed/', 12),
  ('techsauce', 'TechSauce', 'media', 'rss', 'techsauce.co', 1,
    'https://techsauce.co/feed/', 12),
  ('marketingoops', 'Marketing Oops!', 'media', 'rss', 'marketingoops.com', 1,
    'https://www.marketingoops.com/feed/', 12),
  ('thestandard', 'The Standard', 'media', 'rss', 'thestandard.co', 1,
    'https://thestandard.co/feed/', 12),
  ('thumbsup', 'Thumbs Up', 'media', 'rss', 'thumbsup.in.th', 1,
    'https://www.thumbsup.in.th/feed/', 12),
  -- Global lane
  ('producthunt', 'Product Hunt', 'global', 'atom', 'producthunt.com', 2,
    'https://www.producthunt.com/feed', 12),
  ('hackernews', 'Hacker News', 'global', 'rss', 'news.ycombinator.com', 2,
    'https://news.ycombinator.com/rss', 12)
on conflict (source_key) do nothing;

create table if not exists public.raw_signals (
  id uuid primary key default gen_random_uuid(),
  source_key text not null references public.source_registry(source_key) on delete cascade,
  source_domain text not null,
  source_tier integer not null check (source_tier in (1, 2, 3)),
  lane text not null check (lane in ('fast', 'media', 'global', 'authority')),
  canonical_url text not null,
  url text not null,
  title text not null default '',
  summary text not null default '',
  content_hash text not null,
  published_at timestamptz,
  ingested_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  metadata jsonb not null default '{}'::jsonb,
  unique (source_key, canonical_url)
);

create index if not exists raw_signals_lane_ingested_idx
  on public.raw_signals(lane, ingested_at desc);
create index if not exists raw_signals_source_ingested_idx
  on public.raw_signals(source_key, ingested_at desc);
create index if not exists raw_signals_expires_at_idx
  on public.raw_signals(expires_at);

alter table public.source_registry enable row level security;
alter table public.raw_signals enable row level security;

create or replace function public.prune_expired_raw_signals()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer;
begin
  delete from public.raw_signals where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_expired_raw_signals() from public, anon, authenticated;
grant execute on function public.prune_expired_raw_signals() to service_role;
