# Core architecture seams — design

Date: 2026-11-20

## Intent

TrendRail is a manual-only, source-specific collection dashboard. `docs/checklist-arc.md`
describes a different product: a universal search-driven scraping platform. We are not
building that product. We adopt only its three reusable architecture seams so that future
provider work is cheap, job progress is observable, and provider choice is data rather than
hardcoded behavior.

The value is architectural, not visible in the UI. No new provider is wired, no dependency
is installed, and no user-facing control changes.

## Goals

1. Define Python-side provider contracts for search and scraping, with normalized result
   shapes and one shared provider error type, placed beside the existing collector contract.
2. Extend the `jobs` status vocabulary with stage-granular states without breaking the two
   existing workers or the UI poller.
3. Add a `provider_configurations` table holding default and fallback order plus non-secret
   capability and limit metadata, seeded with currently disabled candidate providers.

## Non-goals

- No real integration of ddgs, SearXNG, Serper, Crawl4AI, Firecrawl, or Crawlee.
- No Search Now UI change, no provider picker, no new job-monitor screen.
- No scheduler, no Redis/BullMQ, no S3, no search index, no raw HTML storage.
- No crawling of arbitrary URLs discovered from a search result page.
- No change to the manual-only rule, the owner-approval gate, or the three deployment variants.

## Constraints

- `jobs` is shared by the Node worker (legacy `fetch` and `refresh_views`) and the Python
  collector worker (`collect`). Both must keep working unchanged in behavior.
- The current `jobs.status` check allows `queued`, `running`, `done`, `error`, `cancelled`.
- The UI polls `/api/jobs/active` and renders a progress overlay; an unknown status must not
  break it.
- `source_connections` already stores per-source integration keys. `provider_configurations`
  must not duplicate secret storage.
- Repository rules: English prose in Markdown, no tables in Markdown files, append-only
  migrations, no new dependency, source, or scheduler without owner approval, and finished
  plans under `docs/superpowers/plans/` are deleted after verification.

## Approaches considered

A. Core architecture only — contracts, job stages, and a config table. This is the choice.
   It costs one migration and a few Python modules, adds no dependency, and keeps all current
   behavior. The tradeoff is that no user can see a benefit yet; the payoff arrives when a
   provider is added later.

B. Contracts plus one real provider (ddgs). This would prove the seam end to end but adds a
   dependency and needs owner approval first. Larger and outside the agreed scope.

C. Full checklist implementation — staged queue infrastructure, object storage, several new
   tables, and UI. It conflicts with the manual-only rule and the cost-efficiency principle,
   and would put the working dashboard at risk.

## Decided design

### Provider contracts

Create `backend/providers/contract.py` (stdlib only, no storage access, mirroring the style
of `backend/collectors/contract.py`). It defines:

- `SearchResult` with `title`, `url`, `snippet`, `rank`.
- `SearchResponse` with `keyword`, `provider`, and a list of `SearchResult`. This matches the
  checklist's standardized response exactly.
- `ScrapeResponse` with `url`, `canonical_url`, `title`, `description`, `content`, `language`,
  `published_at`, `extracted_at`, and a `metadata` dict.
- `ProviderError` as the single error type providers raise, with provider id and reason.
- Two protocols, `SearchProvider` and `ScrapeProvider`. Their parameters follow
  `docs/checklist-arc.md`: `search(keyword, language, region, max_results, page) ->
  SearchResponse`, raising `ProviderError` on failure; pagination is expressed by `page`
  and a provider that cannot paginate rejects a page other than the first. `scrape(url) ->
  ScrapeResponse`, raising `ProviderError` on failure. Both are interfaces only: no
  implementation, no registration, and no runtime dispatch.

The module is testable in isolation and adds no import to the running collection path.

### Job stages

Add `searching`, `crawling`, `processing`, `partially_completed`, `failed`, and `completed`
to the `jobs.status` check in a new append-only migration. Keep `queued`, `running`, `done`,
`error`, and `cancelled` for the existing workers.

Define stage classification once in a Python module, for example `backend/job_states.py`,
with `TERMINAL_STATES` and a `is_terminal(status)` helper. The SQL check constraint carries a
comment pointing at that module so there is one canonical list. The TypeScript side must not
copy the list: it treats any status it does not recognize as in-flight, so adding a stage does
not require a web change.

The Node worker keeps its current five states. The Python worker may emit the new stages for
collect jobs but is not required to in this change. The UI overlay therefore keeps working
without modification.

### Provider configuration

Add a `provider_configurations` table in the same migration. Columns: provider id, kind
(`search` or `scrape`), cost tier (`none`, `quota`, or `paid`), enabled flag, default flag,
fallback order, capabilities JSON, limits JSON, setup kind, and timestamps. Enable row-level
security. Writes are service-role only; reads expose only non-secret metadata. No key, cookie,
or token value is stored here.

The setup kind reuses the established `none` / `session` / `byok` vocabulary from
`source_connections`; no new enum is introduced. Seed exactly the five providers named in
`docs/checklist-arc.md`: DDGS, SearXNG, and Serper as `search`; Crawl4AI and Firecrawl as
`scrape`. Crawlee is an optional alternative and is not seeded. A provider that can both
search and scrape, such as Firecrawl, keeps one row whose `capabilities` JSON lists both;
`kind` records its primary role. All rows start with `enabled = false` and no default. The
seed is inert: nothing reads the table at runtime yet, so no behavior changes.

The cost tier and limit metadata exist so a future dispatcher can follow a free-first policy:
prefer tier `none`, then spend tier `quota` before `paid`; deduplicate by canonical URL before
paying for a scrape; fetch the minimum result count and the first page before paginating;
skip a provider near its limit and fall back on a 429 rather than retrying it. This policy is
documented intent only — no dispatcher is built in this change.

## What is left to the builder

Exact file names, the migration filename and ordering, seed metadata values such as capability
and limit details, and test placement are builder decisions. The builder must keep the contracts import-free from the storage
layer, keep the migration append-only, and add focused Python tests for the contract shapes
and the status classifier. The full verification matrix in `AGENTS.md` applies.
