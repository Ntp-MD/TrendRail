import "server-only";

import { type CollectResult, collectGoogleTrends, collectWikipedia } from "@/lib/collect/sources";
import type {
  WorldPulseItem,
  WorldPulseSnapshot,
  WorldPulseSourceHealth,
} from "@/lib/data/overview-pulse-core";

const WORLD_PULSE_TTL_MS = 15 * 60_000;
const WORLD_PULSE_TIMEOUT_MS = 4_500;

let cachedPulse: { expiresAt: number; snapshot: WorldPulseSnapshot } | null = null;
let inflightPulse: Promise<WorldPulseSnapshot> | null = null;

type PulseSource = WorldPulseItem["source"];

type SourceHistory = {
  lastSuccessfulAt: string | null;
  lastKnownPublishedAt: string | null;
};

/**
 * Bounded in-process history: one fixed entry per source, holding only the
 * latest successful check time and latest known publication time. Entries
 * survive failed and empty checks so a bad refresh never erases the last
 * known-good timestamps. Process-local only; nothing is persisted.
 */
const sourceHistory: Record<PulseSource, SourceHistory> = {
  google_trends: { lastSuccessfulAt: null, lastKnownPublishedAt: null },
  wikipedia: { lastSuccessfulAt: null, lastKnownPublishedAt: null },
};

function withTimeout<T>(promise: Promise<T>, fallback: T, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/**
 * Run one collector under the shared timeout and convert any throw or
 * rejection into a failed result for that source only, so one source can
 * never erase the other's data. `checkedAt` is when this source's check
 * settled (success, collector error, or timeout), independent of the other.
 */
async function runSource(
  source: PulseSource,
  collect: () => Promise<CollectResult>,
): Promise<{ result: CollectResult; checkedAt: string }> {
  try {
    const result = await withTimeout(
      collect(),
      { items: [], errors: [`${source}: timeout`] },
      WORLD_PULSE_TIMEOUT_MS,
    );
    return { result, checkedAt: new Date().toISOString() };
  } catch (error) {
    const detail = error instanceof Error ? error.message.trim() : String(error).trim();
    return {
      result: { items: [], errors: [`${source}: ${detail || "collector failed"}`] },
      checkedAt: new Date().toISOString(),
    };
  }
}

/**
 * Newest valid publication time in a result at or before `checkedAt` (when
 * that source's check finished); scrape/`created_at` times never count.
 * Invalid dates and dates after the check finished are ignored, so a future
 * timestamp can never distort reported freshness.
 */
function latestPublishedMs(items: CollectResult["items"], checkedAtMs: number): number | null {
  let best: number | null = null;
  for (const item of items) {
    const ms = Date.parse(item.published || "");
    if (Number.isFinite(ms) && ms <= checkedAtMs && (best === null || ms > best)) best = ms;
  }
  return best;
}

/**
 * Fold one finished check into the bounded history and build its health
 * record. Only an error-free result advances `lastSuccessfulAt` (including
 * a successful empty one) and `lastKnownPublishedAt`; a failed check keeps
 * the historical timestamps untouched.
 */
function recordSourceCheck(
  source: PulseSource,
  result: CollectResult,
  checkedAt: string,
): WorldPulseSourceHealth {
  const history = sourceHistory[source];
  const failed = result.errors.length > 0;
  if (!failed) {
    history.lastSuccessfulAt = checkedAt;
    const candidateMs = latestPublishedMs(result.items, Date.parse(checkedAt));
    if (candidateMs !== null) {
      const previousMs = history.lastKnownPublishedAt
        ? Date.parse(history.lastKnownPublishedAt)
        : null;
      if (previousMs === null || !Number.isFinite(previousMs) || candidateMs > previousMs) {
        history.lastKnownPublishedAt = new Date(candidateMs).toISOString();
      }
    }
  }
  return {
    state: failed ? "failed" : result.items.length > 0 ? "ok" : "empty",
    checkedAt,
    lastSuccessfulAt: history.lastSuccessfulAt,
    lastKnownPublishedAt: history.lastKnownPublishedAt,
    count: result.items.length,
    errors: [...result.errors],
  };
}

async function fetchWorldPulseFresh(): Promise<WorldPulseSnapshot> {
  const [trendsCheck, wikiCheck] = await Promise.all([
    runSource("google_trends", () => collectGoogleTrends("*")),
    runSource("wikipedia", () => collectWikipedia("*")),
  ]);
  const trendsResult = trendsCheck.result;
  const wikiResult = wikiCheck.result;

  const trends: WorldPulseItem[] = trendsResult.items.slice(0, 8).map((item, idx) => {
    const traffic = item.body.replace(/^Approx\.\s*traffic:\s*/i, "").trim();
    return {
      id: `gt-${idx}-${item.title}`,
      title: item.title,
      url: item.url,
      source: "google_trends",
      badge: traffic && traffic !== item.title ? traffic : `#${idx + 1}`,
      publishedAt: item.published || item.created_at,
    };
  });

  const wiki: WorldPulseItem[] = wikiResult.items.slice(0, 8).map((item, idx) => ({
    id: `wk-${idx}-${item.title}`,
    title: item.title,
    url: item.url,
    source: "wikipedia",
    badge: item.views != null ? formatCompactCount(item.views) : `#${idx + 1}`,
    publishedAt: item.published || item.created_at,
  }));

  return {
    fetchedAt: new Date().toISOString(),
    trends,
    wiki,
    errors: [...trendsResult.errors, ...wikiResult.errors],
    // Recorded in source order (trends, then wiki) regardless of which
    // source finished first.
    sourceHealth: {
      google_trends: recordSourceCheck("google_trends", trendsResult, trendsCheck.checkedAt),
      wikipedia: recordSourceCheck("wikipedia", wikiResult, wikiCheck.checkedAt),
    },
  };
}

/**
 * Fetch live Thailand public trend feeds (Google Trends TH + Wikipedia Top TH)
 * with a 15-minute in-memory cache so Overview renders stay fast and fail-soft.
 */
export async function getWorldPulse(forceRefresh = false): Promise<WorldPulseSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedPulse && cachedPulse.expiresAt > now) {
    return cachedPulse.snapshot;
  }
  if (!inflightPulse) {
    inflightPulse = fetchWorldPulseFresh()
      .then((snapshot) => {
        // Cache for 15 minutes when at least one source succeeded; 2 minutes on full failure.
        const ttl =
          snapshot.trends.length > 0 || snapshot.wiki.length > 0 ? WORLD_PULSE_TTL_MS : 2 * 60_000;
        cachedPulse = { expiresAt: Date.now() + ttl, snapshot };
        return snapshot;
      })
      .finally(() => {
        inflightPulse = null;
      });
  }
  return inflightPulse;
}
