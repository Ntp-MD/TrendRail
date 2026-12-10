# TrendRail and Raily Master Plan: Ecosystem Lock-in and Consensus-First RAG

Primary goal: build a Thai-first AI marketing assistant platform that users open as their first screen of the day ahead of general-purpose AI tools (ChatGPT, Gemini, Claude) by combining three advantages general assistants do not build deeply: Live Thai Market Context, Cross-Source Consensus, and Private Workspace Memory.

## Two-tier product strategy

TrendRail operates on a two-tier acquisition and retention funnel:

- **Tier 1: TrendRail Free (No-Login acquisition).** Zero-friction entry where visitors open the web app and ask daily marketing questions immediately. Answers draw automatically from the Central Consensus RAG and the Thai Marketing Calendar, returning structured marketing outputs with a Consensus Receipt and clickable source links. Switching cost is moderate because speed and Thai market freshness outperform generic chat.
- **Tier 2: TrendRail Workspace (Logged-in lock-in).** Returning members land in their brand Command Center powered by Raily Assistant, combining live Thai market signals with watch topics, real competitor tracking (Watchdog), Business Persona, uploaded brand documents, and Raily Brain memory. Outputs turn into to-dos, briefs, content plans, competitor price checks, and shareable report links in one click. Switching cost is high because brand memory, playbooks, files, and competitor history compound inside the workspace.

## Dual-layer RAG and cross-source consensus architecture

The knowledge engine builds on Supabase `pgvector` and PostgreSQL Full-Text Search (Hybrid Search) to keep unit costs low:

- **Layer 1: Central Marketing RAG (Shared).** A shared market knowledge pool used by all visitors, including Free No-Login users. Ingestion and embedding costs are paid once per day across the entire platform.
- **Layer 2: Private Workspace RAG (Isolated).** Strictly isolated via Supabase RLS (`workspace_id`), storing brand PDFs, DOCX files, CSV reports (`csv-import.ts`), brand pages, competitor URLs (`competitor-url-source.ts`), and Raily Brain memories.
- **Fusion Query Engine.** For logged-in workspaces, queries retrieve from both layers simultaneously so live Thai market signals collide with the brand's own products, pricing, tone, and competitors.

Cross-source consensus pipeline rules:

1. **Staging (`raw_signals`).** Ingest zero-auth items into a short-lived staging table (7 to 14 day TTL) with metadata (`source_domain`, `source_tier`, `published_at`).
2. **Semantic clustering.** Group items covering the same topic across sources using cosine similarity between `0.78` and `0.90`.
3. **Anti-PR and anti-hoax guardrails.** Collapse near-duplicate press releases with similarity above `0.92` into a single PR Cluster vote, and require at least one Tier 1 source (established business media or official open data) before promoting a claim into the shared knowledge base.
4. **Three confidence tiers.** Emerging Signal (1 source, stays in `raw_signals` and is labeled clearly as single-source when answering breaking questions), Corroborated (at least 2 independent sources including Tier 1, extracted as Agreed Facts into `central_knowledge_chunks` with a 45-day TTL), and High Consensus (at least 3 independent sources or cross-type confirmation, labeled Verified Market Consensus and distilled into Weekly Industry Digests).
5. **Time-decay ranking.** Rank retrieval results using `Final Score = Semantic Score * Freshness Weight`, exempting Evergreen Playbooks and annual macro statistics.

## Zero-auth data sources

Every central ingestion source operates without paid API keys or user login:

- **Fast Lane (every 2 to 4 hours):** Google Trends Thailand RSS (`https://trends.google.com/trending/rss?geo=TH`), Wikipedia Thailand top pageviews REST API (`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/{YYYY}/{MM}/{DD}` with an explicit `User-Agent`), and Google News Thailand RSS (`https://news.google.com/rss/search?q={keyword}&hl=th&gl=TH&ceid=TH:th`, including `site:pantip.com` queries for Thai consumer voice).
- **Media and Global Lane (2 to 3 times daily):** Thai business and marketing RSS feeds (`https://www.brandbuffet.in.th/feed/`, `https://brandinside.asia/feed/`, `https://techsauce.co/feed/`, `https://www.marketingoops.com/feed/`, `https://thestandard.co/feed/`, and `https://www.thumbsup.in.th/feed/` — verified via live smoke test because the `/feed/digital-advertising/` path returns zero items), plus Global MarTech and AI feeds (`https://www.producthunt.com/feed` and `https://news.ycombinator.com/rss`).
- **Optional Media Lane (daily via Paired Agent):** YouTube Channel XML feeds (`https://www.youtube.com/feeds/videos.xml?channel_id={UC_ID}`) run through the paired agent to avoid datacenter IP 404 responses.
- **Authority Lane (weekly, monthly, or quarterly):** World Bank API v2 for Thailand (`https://api.worldbank.org/v2/country/THA/indicator/{code}?format=json`), Frankfurter FX API (`https://api.frankfurter.dev/v1/latest?base=USD&symbols=THB`), and public CSV datasets from ETDA (`opendata.etda.or.th`) and DBD (`opendata.dbd.go.th`) converted into Evergreen Fact Cards.
- **Built-in calendar:** Internal Thai Marketing Calendar modules (`thai-calendar.ts`, `thai-holidays.ts`).
- **Excluded sources:** Reddit RSS (permanently closed) and APIs requiring registration or auth keys (BOT Open API, Data.go.th API, YouTube Data API v3).

## Four-phase roadmap, QA gates, and KPIs

### Phase 1 (Months 1 to 2): Zero-auth ingestion, consensus central RAG, and free chat

- **1.1 Zero-Auth Ingestion and True Health Check.** Fetch Fast and Media lanes with `Promise.allSettled`, `ETag`, and `If-Modified-Since`, tracking `last_http_status` separately from `last_new_item_at`. Functional QA: simulated 403 or timeout must not block other sources, and a source returning HTTP 200 with no new items for over 24 hours must flip from `ok` to `stale`. Success KPI: at least 99% cron success over 14 days, with freshness under 4 hours (Fast) and 12 hours (Media).
- **1.2 Consensus Engine (Anti-PR and Tiering).** Run semantic clustering, collapse PR duplicates above `0.92`, enforce Tier 1 confirmation, and write Agreed Facts into `central_knowledge_chunks`. Functional QA: 4 identical PR copies count as 1 vote, an unverified rumor without Tier 1 never enters central chunks, and 3 independent outlets earn `High Consensus`. Success KPI: at least 90% precision on 50 sampled cards per week and at least 70% duplicate chunk reduction.
- **1.3 Hybrid Search and Time-Decay.** Combine vector similarity and Thai full-text search multiplied by freshness weight (exempting evergreen stats). Functional QA: 20 test queries (10 breaking news, 10 evergreen stats) return recent news ahead of 6-month-old stories in Top-5. Success KPI: at least 85% Top-5 retrieval hit rate and query latency under 250 ms.
- **1.4 Free No-Login Chat and Consensus Receipts.** Full-screen free chat gated by `guest-quota.ts`, answering with marketing structure, Consensus Receipts (`Verified across X sources`), and context caching. Functional QA: incognito test returns clickable source links, enforces quota gate with sign-in prompt, and abstains honestly when data is missing. Success KPI: time-to-first-token under 3 seconds, full reply under 15 seconds, hallucination or broken links under 2%, and free-mode API cost under `$0.005` per message.

### Phase 2 (Months 3 to 5): Private workspace RAG and ecosystem lock-in

- **2.1 Private Workspace RAG (Layer 2).** Upload PDF, DOCX, CSV, brand URLs, and competitor pricing pages isolated by RLS (`workspace_id`). Functional QA: cross-workspace query from Workspace B returns zero results from Workspace A, and workspace-specific numbers cite exact uploaded files. Success KPI: `0%` cross-workspace leakage and at least 90% document answer accuracy.
- **2.2 Dual-Layer Fusion Query Router.** Route queries automatically across Central RAG, Private RAG, or Fusion mode. Functional QA: 30 test prompts (10 per route) combine market trends with brand files accurately. Success KPI: at least 90% routing accuracy and thumbs-up scores in Fusion mode at least 20% higher than Free mode.
- **2.3 Semantic Persona Matching.** Replace literal keyword matching with vector similarity against the Business Persona. Functional QA: prior false-positive cases such as `"huawei watch d3"` matching `"watch"` no longer trigger High priority alerts. Success KPI: false-positive alert rate under 10% and alert click-through rate at least 25%.
- **2.4 Unified Raily UX and Handoff.** Consolidate Business Lead and Raily into one assistant identity with consistent Thai pronoun registers and seamless guest-to-onboarding handoff. Functional QA: clicking the free-chat CTA and signing in pre-drafts the Business Persona from prior context, with zero mixed Thai politeness markers across 20 chats. Success KPI: 8% to 12% guest-to-signup conversion and at least 50% onboarding completion within 5 minutes.

### Phase 3 (Months 6 to 10): Authority open data, knowledge distillation, and viral growth

- **3.1 Zero-Auth Macro and Open Data.** Ingest World Bank, Frankfurter, ETDA, and DBD datasets as Evergreen Fact Cards with year, unit, and source metadata protected from time-decay. Success KPI: 100% metadata completeness and open-data citations in at least 40% of strategy chats.
- **3.2 Consumer Pain-Point Pipeline.** Ingest Pantip consumer discussions via Google News RSS (`site:pantip.com`) by industry. Success KPI: zero IP bans over 30 days and 30 to 50 new Pain-Point Cards per week.
- **3.3 Hierarchical RAG (Weekly Digest).** Extend `weekly-synthesis.ts` to distill weekly `High Consensus` industry digests and prune expired raw signals. Success KPI: at least 50% input token reduction on 1 to 3 month lookback questions while keeping `pgvector` storage within quota.
- **3.4 Viral Shareable Reports.** Share analysis snapshots via `/share/[token]` with Consensus Badges and a free-chat CTA while isolating private workspace data. Success KPI: at least 3 visits per shared link and at least 15% viral conversion into free chat.

### Phase 4 (Months 11 to 18+): Data moat, habit loops, and monetization

- **4.1 Proactive Morning Brief.** Deliver 3 persona-matched market signals and competitor updates daily via LINE OA or Email with deep links into Raily chat and working unsubscribe controls. Success KPI: at least 35% email open rate or 20% LINE click-back, lifting D7 and D30 retention by at least 1.5x.
- **4.2 Anonymized Crowd-Trend Index.** Synthesize k-anonymous (`>= 10` workspaces per category) industry interest indices back into the central pool. Success KPI: 100% privacy audit pass rate and growing quarterly citations.
- **4.3 Tiered Monetization and Agency.** Launch Pro (unlimited files, daily competitor monitoring) and Agency (multi-workspace isolation, white-label, MCP/API). Success KPI: 3% to 5% free-to-paid conversion among active workspaces and at least 100% agency Net Revenue Retention.

## End-to-end field QA gates

1. **Zero-Auth Smoke Test (weekly):** HTTP GET every URL in `source_registry`, verifying `200`/`304`, XML/JSON parsing, and item freshness against SLA.
2. **Consensus Stress Test (30-case golden dataset):** Verify PR copy deduplication, clickbait rejection, single-source labeling, and multi-outlet consensus at 90% accuracy or higher.
3. **Blind Comparison Test (Raily vs ChatGPT and Gemini):** 5 to 10 marketers score 20 Thai marketing prompts blind; Raily must win or tie on freshness and Thai context in at least 75% of cases.
4. **Security and Isolation Penetration Check:** Cross-workspace API calls and prompt-injection extraction tests must produce zero leaks.
5. **Cost and Quota Load Test:** Simulate 1,000 daily Free No-Login queries to verify cache hit rate, `guest-quota.ts` enforcement, and daily LLM cost.

## North Star Scorecard

- **Evidence Trust Rate:** at least 75% of replies carry a Consensus Receipt and receive positive feedback or follow-up action.
- **Guest-to-Signup Conversion:** 8% to 12% of Free No-Login users open a workspace within 7 days.
- **Workspace Activation Rate:** at least 40% reach 1 Business Persona, at least 2 files or URLs, at least 2 competitors, and at least 5 memories within 14 days.
- **D30 Active Workspace Retention:** at least 35% overall (at least 55% among activated workspaces) returning at least twice per week on day 30.
- **Free-Tier Unit Cost:** below `$0.15` per free user per month across tokens and database usage.
