# Presentaion Style

- monroe motivated sequence
- need
- sactisfaction
- visualization
- action

# Scrap shot solution

1. Owner Hub - queue and store on account user request supabase
2. Backend API serverless - queue
3. Installer additional worker on the user's PC — customer device agent is built, packaged, and in the owner pilot; see [deploy](deploy.md)

# Source condition

## 1. Free — no key required

- YouTube (youtube) — video card, views, inline scrape; limit: none in code
- Google News (gnews) — news headline card, no metric, RSS; limit: none in code, RSS time window only
- TikTok Ads (ttads) — ad creative card, likes; limit: none in code, 7/30/180-day period window
- GDELT (gdelt) — collector content record, dry run (429); limit: provider 429, dry run only
- YouTube channel feeds (S06) — planned, video card, no keyword search; limit: not defined
- Google Trends TH (S03) — planned, signal record (interest over time); limit: not defined, unofficial endpoint
- Hacker News (S04) — planned comeback, story card, points; limit: not defined
- Manual (manual) — manual entry, no collector, no metric; limit: none, human input
- SearXNG — metasearch results, self-host, no key; limit: none on self-host, public instances may rate-limit
- ddgs — metasearch library, no key; limit: none documented, educational use
- Crawl4AI (self-host) — web crawler, no key; limit: own infrastructure
- Firecrawl (self-host / keyless) — scrape/search, no key; limit: keyless tier rate-limited, numbers not stated

## 2. Free — a free key can be registered

- Bluesky AppView (S01) — post card, likes/reposts/replies; limit: not specified in code
- Bluesky Jetstream (S01b) — planned, post stream; limit: not defined
- Mastodon (S05) — planned, status card, boosts/favourites; limit: per instance, not defined
- Common Crawl (S08) — planned, dataset snapshot, no metric; limit: not defined
- RSSHub (S10) — planned, generic feed item; limit: self-host dependent
- TikTok (tiktok) — video card, plays, login session; limit: not specified in code
- Facebook Ads (fbads) — ad card, no metric, login session; limit: not specified in code

## 3. Free — free key with limits (rate limit / quota)

- Wikimedia Analytics (S07) — planned, pageview signal; limit: rate-limited key, quota not stated
- data.go.th (S09) — planned, dataset record; limit: per-dataset quota, not stated
- Crawl4AI (cloud) — scrape/search/serp, 1,000 free credits per month; limit: 10/min, 2 concurrent
- Firecrawl (cloud) — scrape/search, 1,000 free credits per month; limit: 1,000 credits/month, no card
- Serper — Google SERP, 2,500 free queries; limit: 2,500 queries, no card
- Apify — Actor runs, free tier for new accounts; limit: free tier quota per account

## 4. Paid / approval-gated key

- Meta Ad Library (S11) — approval-gated, typed ad records (spend/reach); limit: Meta app review, no quota stated
- TikTok Creative Center (S12) — manual-first, ad creative detail; limit: no supported API
- Facebook (facebook) — schema-only, page-post shape, no collector; limit: n/a
- Crawl4AI (cloud paid) — from $10/month; limit: 120/min, 10 concurrent
- Firecrawl (cloud paid) — from $19/month; limit: 5,000 credits/month on Hobby
- Apify — pay per event or usage; limit: cap with maxTotalChargeUsd
- Serper — paid credits after 2,500 free; limit: 50–300 queries/sec by plan
