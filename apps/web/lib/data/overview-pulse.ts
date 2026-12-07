import "server-only";

import { collectGoogleTrends, collectWikipedia } from "@/lib/collect/sources";
import type { WorldPulseItem, WorldPulseSnapshot } from "@/lib/data/overview-pulse-core";

const WORLD_PULSE_TTL_MS = 15 * 60_000;
const WORLD_PULSE_TIMEOUT_MS = 4_500;

let cachedPulse: { expiresAt: number; snapshot: WorldPulseSnapshot } | null = null;
let inflightPulse: Promise<WorldPulseSnapshot> | null = null;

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

async function fetchWorldPulseFresh(): Promise<WorldPulseSnapshot> {
  const [trendsResult, wikiResult] = await Promise.all([
    withTimeout(
      collectGoogleTrends("*"),
      { items: [], errors: ["google_trends: timeout"] },
      WORLD_PULSE_TIMEOUT_MS,
    ),
    withTimeout(
      collectWikipedia("*"),
      { items: [], errors: ["wikipedia: timeout"] },
      WORLD_PULSE_TIMEOUT_MS,
    ),
  ]);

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
          snapshot.trends.length > 0 || snapshot.wiki.length > 0
            ? WORLD_PULSE_TTL_MS
            : 2 * 60_000;
        cachedPulse = { expiresAt: Date.now() + ttl, snapshot };
        return snapshot;
      })
      .finally(() => {
        inflightPulse = null;
      });
  }
  return inflightPulse;
}
