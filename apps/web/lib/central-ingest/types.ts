/**
 * Shared shapes for the Phase 1.1 central zero-auth ingestion engine.
 * `SourceRegistryRow` mirrors `public.source_registry` and `RawSignalInsert`
 * mirrors `public.raw_signals` (see 20261210000000_central_zero_auth_ingestion.sql).
 */

export type Lane = "fast" | "media" | "global" | "authority";
export type LaneFilter = Lane | "all";
export type ParserKind = "google_trends_rss" | "wikipedia_pageviews" | "rss" | "atom";
export type HealthStatus = "unknown" | "ok" | "stale" | "error";
export type SourceTier = 1 | 2 | 3;

/** One seeded feed from `public.source_registry`. */
export type SourceRegistryRow = {
  source_key: string;
  name: string;
  lane: Lane;
  parser_kind: ParserKind;
  source_domain: string;
  source_tier: SourceTier;
  feed_url: string;
  enabled: boolean;
  sla_hours: number;
  stale_after_hours: number;
  etag: string | null;
  last_modified: string | null;
  health_status: HealthStatus;
  last_checked_at: string | null;
  last_http_status: number | null;
  last_new_item_at: string | null;
  consecutive_failures: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

/** One parsed item, before/after enrichment with its registry source fields. */
export type ParsedSignal = {
  source_key: string;
  source_domain: string;
  source_tier: SourceTier;
  lane: Lane;
  canonical_url: string;
  url: string;
  title: string;
  summary: string;
  content_hash: string;
  published_at: string | null;
  metadata: Record<string, unknown>;
};

/** Row shape accepted by the `raw_signals` upsert. */
export type RawSignalInsert = ParsedSignal;

/** Per-source outcome returned by the runner and surfaced by the cron route. */
export type SourceIngestResult = {
  source_key: string;
  lane: Lane;
  parser_kind: ParserKind;
  httpStatus: number | null;
  last_http_status: number | null;
  parsedCount: number;
  insertedCount: number;
  healthStatus: HealthStatus;
  health_status: HealthStatus;
  lastNewItemAt: string | null;
  last_new_item_at: string | null;
  consecutiveFailures: number;
  error: string | null;
};

/** Aggregate outcome of one `runCentralIngest` pass. */
export type CentralIngestResult = {
  ok: boolean;
  lane: LaneFilter;
  checkedAt: string;
  pruned: number;
  totals: {
    sources: number;
    parsed: number;
    inserted: number;
    ok: number;
    stale: number;
    error: number;
  };
  sources: SourceIngestResult[];
};

/**
 * Persistence seam for the runner. Production uses the Supabase-backed store
 * below; offline tests inject an in-memory store so no network or database is
 * needed. `upsertSignals` must return the exact number of newly inserted rows.
 */
export type CentralIngestStore = {
  listSources: (lane: LaneFilter) => Promise<SourceRegistryRow[]>;
  upsertSignals: (rows: RawSignalInsert[]) => Promise<number>;
  updateSource: (sourceKey: string, update: Record<string, unknown>) => Promise<void>;
  pruneExpired: () => Promise<number>;
};

export type FetchImpl = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  status: number;
  ok?: boolean;
  headers?: {
    get?: (name: string) => string | null;
  };
  text: () => Promise<string>;
}>;
