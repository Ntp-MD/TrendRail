/**
 * Central zero-auth ingestion runner (Phase 1.1).
 *
 * Fetches every enabled registry source concurrently with conditional
 * requests (`If-None-Match` / `If-Modified-Since`), a 12s timeout, and
 * `Promise.allSettled` isolation so one source's 403/timeout/parse failure
 * never blocks its siblings. Parsed items are upserted into `raw_signals`
 * ignoring duplicates (returning the exact newly inserted count), health is
 * written back to `source_registry` via the pure `computeSourceHealthUpdate`,
 * and expired signals are pruned at the end of each pass.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

import { computeSourceHealthUpdate } from "./health";
import { isOffTopicNoiseSignal } from "./hygiene";
import { parseFeed } from "./parsers";
import type {
  CentralIngestResult,
  CentralIngestStore,
  FetchImpl,
  LaneFilter,
  RawSignalInsert,
  SourceIngestResult,
  SourceRegistryRow,
} from "./types";

export const CENTRAL_INGEST_TIMEOUT_MS = 12_000;
export const CENTRAL_INGEST_USER_AGENT = "TrendRail/1.0 (+https://trendrail.vercel.app)";

export type RunCentralIngestOptions = {
  lane?: LaneFilter;
  fetchImpl?: FetchImpl;
  now?: Date | string;
  store?: CentralIngestStore;
  /** Supabase client override; ignored when `store` is provided. */
  client?: SupabaseClient;
  timeoutMs?: number;
};

/** Supabase-backed store used in production (service role via `supabaseAdmin`). */
export function createSupabaseCentralIngestStore(
  db: SupabaseClient = supabaseAdmin(),
): CentralIngestStore {
  return {
    async listSources(lane: LaneFilter): Promise<SourceRegistryRow[]> {
      let query = db.from("source_registry").select("*").eq("enabled", true);
      if (lane !== "all") query = query.eq("lane", lane);
      const { data, error } = await query.order("source_key", { ascending: true });
      if (error) throw new Error(`list sources: ${error.message}`);
      return (data ?? []) as SourceRegistryRow[];
    },
    async upsertSignals(rows: RawSignalInsert[]): Promise<number> {
      if (rows.length === 0) return 0;
      const { data, error } = await db
        .from("raw_signals")
        .upsert(rows, { onConflict: "source_key,canonical_url", ignoreDuplicates: true })
        .select("canonical_url");
      if (error) throw new Error(`upsert raw_signals: ${error.message}`);
      // ignoreDuplicates returns only the rows actually inserted.
      return Array.isArray(data) ? data.length : 0;
    },
    async updateSource(sourceKey: string, update: Record<string, unknown>): Promise<void> {
      const { error } = await db.from("source_registry").update(update).eq("source_key", sourceKey);
      if (error) throw new Error(`update source ${sourceKey}: ${error.message}`);
    },
    async pruneExpired(): Promise<number> {
      const { data, error } = await db.rpc("prune_expired_raw_signals");
      if (error) throw new Error(`prune_expired_raw_signals: ${error.message}`);
      const count = typeof data === "number" ? data : Number(data);
      return Number.isFinite(count) ? count : 0;
    },
  };
}

/** Fill `{YYYY}/{MM}/{DD}` feed templates (Wikipedia) for UTC 2 days ago. */
export function resolveFeedUrl(feedUrl: string, now: Date): string {
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2));
  const yyyy = String(target.getUTCFullYear());
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  return feedUrl.split("{YYYY}").join(yyyy).split("{MM}").join(mm).split("{DD}").join(dd);
}

function responseStatus(response: Awaited<ReturnType<FetchImpl>>): number {
  if (typeof response.status === "number") return response.status;
  if (response.ok === false) return 500;
  return 200;
}

function headerValue(response: Awaited<ReturnType<FetchImpl>>, name: string): string | null {
  const headers: unknown = response.headers;
  if (!headers) return null;
  if (typeof (headers as { get?: unknown }).get === "function") {
    const getter = (headers as { get: (key: string) => string | null }).get.bind(headers);
    return getter(name) ?? getter(name.toLowerCase());
  }
  if (headers instanceof Map) {
    for (const [key, value] of headers.entries()) {
      if (String(key).toLowerCase() === name.toLowerCase()) return String(value);
    }
    return null;
  }
  if (typeof headers === "object") {
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      if (key.toLowerCase() === name.toLowerCase() && value !== undefined && value !== null) {
        return String(value);
      }
    }
  }
  return null;
}

function toResult(
  source: SourceRegistryRow,
  fields: {
    httpStatus: number | null;
    parsedCount: number;
    insertedCount: number;
    healthStatus: SourceIngestResult["healthStatus"];
    lastNewItemAt: string | null;
    consecutiveFailures: number;
    error: string | null;
  },
): SourceIngestResult {
  return {
    source_key: source.source_key,
    lane: source.lane,
    parser_kind: source.parser_kind,
    httpStatus: fields.httpStatus,
    last_http_status: fields.httpStatus,
    parsedCount: fields.parsedCount,
    insertedCount: fields.insertedCount,
    healthStatus: fields.healthStatus,
    health_status: fields.healthStatus,
    lastNewItemAt: fields.lastNewItemAt,
    last_new_item_at: fields.lastNewItemAt,
    consecutiveFailures: fields.consecutiveFailures,
    error: fields.error,
  };
}

export type IngestSourceDeps = {
  fetchImpl: FetchImpl;
  store: CentralIngestStore;
  now: Date;
  timeoutMs: number;
};

/** Ingest one source; known failures become an `error` health result, never a throw for siblings. */
export async function ingestSource(
  source: SourceRegistryRow,
  deps: IngestSourceDeps,
): Promise<SourceIngestResult> {
  let httpStatus: number | null = null;
  let parsedCount = 0;
  let insertedCount = 0;
  let etag: string | null = null;
  let lastModified: string | null = null;

  const persistHealth = async (health: ReturnType<typeof computeSourceHealthUpdate>) => {
    const update: Record<string, unknown> = { ...health };
    if (etag) update.etag = etag;
    if (lastModified) update.last_modified = lastModified;
    await deps.store.updateSource(source.source_key, update);
  };

  try {
    const headers: Record<string, string> = {
      "User-Agent": CENTRAL_INGEST_USER_AGENT,
    };
    if (source.etag) headers["If-None-Match"] = source.etag;
    if (source.last_modified) headers["If-Modified-Since"] = source.last_modified;

    const response = await deps.fetchImpl(resolveFeedUrl(source.feed_url, deps.now), {
      headers,
      signal: AbortSignal.timeout(deps.timeoutMs),
    });
    httpStatus = responseStatus(response);
    etag = headerValue(response, "etag");
    lastModified = headerValue(response, "last-modified");

    if (httpStatus === 304) {
      // Not modified: no body to parse, no new items.
    } else if (httpStatus >= 400) {
      throw new Error(`HTTP ${httpStatus}`);
    } else {
      const body = await response.text();
      const parsed = parseFeed(source.parser_kind, body, source, deps.now);
      parsedCount = parsed.length;
      const seen = new Set<string>();
      const rows: RawSignalInsert[] = [];
      for (const signal of parsed) {
        if (!signal.canonical_url || seen.has(signal.canonical_url)) continue;
        if (
          isOffTopicNoiseSignal({
            title: signal.title,
            summary: signal.summary,
            lane: source.lane,
            sourceKey: source.source_key,
          })
        ) {
          continue;
        }
        seen.add(signal.canonical_url);
        rows.push({
          ...signal,
          source_key: source.source_key,
          source_domain: source.source_domain || signal.source_domain,
          source_tier: source.source_tier,
          lane: source.lane,
        });
      }
      if (rows.length > 0) {
        insertedCount = await deps.store.upsertSignals(rows);
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const health = computeSourceHealthUpdate({
      httpStatus,
      insertedCount,
      error: message,
      lastNewItemAt: source.last_new_item_at,
      consecutiveFailures: source.consecutive_failures,
      staleAfterHours: source.stale_after_hours ?? 24,
      now: deps.now,
    });
    await persistHealth(health);
    return toResult(source, {
      httpStatus,
      parsedCount,
      insertedCount,
      healthStatus: health.health_status,
      lastNewItemAt: health.last_new_item_at,
      consecutiveFailures: health.consecutive_failures,
      error: health.last_error,
    });
  }

  const health = computeSourceHealthUpdate({
    httpStatus,
    insertedCount,
    lastNewItemAt: source.last_new_item_at,
    consecutiveFailures: source.consecutive_failures,
    staleAfterHours: source.stale_after_hours ?? 24,
    now: deps.now,
  });
  await persistHealth(health);
  return toResult(source, {
    httpStatus,
    parsedCount,
    insertedCount,
    healthStatus: health.health_status,
    lastNewItemAt: health.last_new_item_at,
    consecutiveFailures: health.consecutive_failures,
    error: health.last_error,
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run one ingestion pass over the enabled sources (optionally one lane).
 * Every source is isolated via `Promise.allSettled`; expired signals are
 * pruned after all sources settle.
 */
export async function runCentralIngest(
  options: RunCentralIngestOptions = {},
): Promise<CentralIngestResult> {
  const lane: LaneFilter = options.lane ?? "all";
  const now =
    options.now instanceof Date ? options.now : options.now ? new Date(options.now) : new Date();
  const store =
    options.store ?? createSupabaseCentralIngestStore(options.client ?? supabaseAdmin());
  const fetchImpl: FetchImpl = options.fetchImpl ?? (fetch as FetchImpl);
  const timeoutMs = options.timeoutMs ?? CENTRAL_INGEST_TIMEOUT_MS;

  const listed = await store.listSources(lane);
  const sources = listed.filter(
    (source) => source.enabled !== false && (lane === "all" || source.lane === lane),
  );

  const settled = await Promise.allSettled(
    sources.map((source) => ingestSource(source, { fetchImpl, store, now, timeoutMs })),
  );

  const results: SourceIngestResult[] = settled.map((outcome, index) => {
    const source = sources[index];
    if (outcome.status === "fulfilled") return outcome.value;
    const message = errorMessage(outcome.reason);
    return toResult(source, {
      httpStatus: null,
      parsedCount: 0,
      insertedCount: 0,
      healthStatus: "error",
      lastNewItemAt: source.last_new_item_at ?? null,
      consecutiveFailures: (source.consecutive_failures ?? 0) + 1,
      error: message,
    });
  });

  let pruned = 0;
  let pruneFailed = false;
  try {
    pruned = await store.pruneExpired();
  } catch {
    pruned = 0;
    pruneFailed = true;
  }

  const totals = {
    sources: results.length,
    parsed: results.reduce((sum, result) => sum + result.parsedCount, 0),
    inserted: results.reduce((sum, result) => sum + result.insertedCount, 0),
    ok: results.filter((result) => result.healthStatus === "ok").length,
    stale: results.filter((result) => result.healthStatus === "stale").length,
    error: results.filter((result) => result.healthStatus === "error").length,
  };

  return {
    ok: totals.error === 0 && !pruneFailed,
    lane,
    checkedAt: now.toISOString(),
    pruned,
    totals,
    sources: results,
  };
}
