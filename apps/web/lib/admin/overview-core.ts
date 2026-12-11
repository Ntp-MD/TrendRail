import type { PlanTier } from "@/lib/phase4/tiers";
import { normalizeJarvisBrainState } from "@/lib/rail/brain-core";

/**
 * Pure owner-console overview types and helpers shared by the server loader
 * (`overview.ts`, service-role reads) and the client console. No server-only
 * imports here so the client bundle can use the filter/summary helpers.
 */

export type AdminSourceRow = {
  source_key: string;
  name: string;
  lane: string;
  health_status: string;
  last_http_status: number | null;
  last_new_item_at: string | null;
  consecutive_failures: number;
  last_checked_at: string | null;
  enabled: boolean;
  source_domain: string;
  source_tier: number;
  last_error: string | null;
};

export type AdminChunkRow = {
  id: string;
  title: string;
  confidence_tier: string;
  source_count: number;
  source_domains: string[];
  created_at: string | null;
  expires_at: string | null;
  metadata: unknown;
  cluster_key: string | null;
  lane: string | null;
  is_evergreen: boolean;
};

export type AdminGuestQuotaDay = {
  quota_day: string;
  total_requests: number;
  unique_guests: number;
  ips_at_cap: number;
};

export type AdminWorkspaceRow = {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: string | null;
  plan_tier: PlanTier;
  max_knowledge_files: number;
  daily_competitor_monitor: boolean;
  morning_brief_enabled: boolean;
  morning_brief_channel: string;
  white_label_brand: string | null;
  tier_updated_at: string | null;
  counts: {
    knowledge_docs: number | null;
    competitors: number | null;
    memories: number | null;
  };
};

export type AdminOverview = {
  generated_at: string;
  unavailable_sections: string[];
  quota_daily_cap: number;
  counts: {
    sources: number | null;
    sources_healthy: number | null;
    chunks_total: number | null;
    chunks_recent: number | null;
    workspaces: number | null;
    guest_requests_14d: number | null;
    guest_days_14d: number | null;
    ips_at_cap_14d: number | null;
  };
  sources: AdminSourceRow[];
  chunks: AdminChunkRow[];
  guest_quota: AdminGuestQuotaDay[];
  workspaces: AdminWorkspaceRow[];
};

/* ------------------------------------------------------------------ */
/* Pure helpers (unit-tested offline).                                 */
/* ------------------------------------------------------------------ */

/** Distinct `source_domain` values from a chunk `sources` jsonb array, in order. */
export function extractSourceDomains(sources: unknown): string[] {
  if (!Array.isArray(sources)) return [];
  const domains: string[] = [];
  for (const entry of sources) {
    if (!entry || typeof entry !== "object") continue;
    const domain = (entry as { source_domain?: unknown }).source_domain;
    if (typeof domain === "string" && domain.trim() && !domains.includes(domain.trim())) {
      domains.push(domain.trim());
    }
  }
  return domains;
}

export type GuestQuotaRow = {
  quota_day?: unknown;
  ip_hash?: unknown;
  used_count?: unknown;
};

/**
 * Aggregate `rail_guest_quota` rows (one row per IP per day) into daily
 * summaries. `unique_guests` is the row count for the day; `ips_at_cap`
 * counts IPs whose `used_count` reached the daily cap.
 */
export function summarizeGuestQuota(
  rows: readonly GuestQuotaRow[],
  cap: number,
): AdminGuestQuotaDay[] {
  const byDay = new Map<string, AdminGuestQuotaDay>();
  for (const row of rows) {
    const day = typeof row.quota_day === "string" ? row.quota_day.slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const used =
      typeof row.used_count === "number" && Number.isFinite(row.used_count)
        ? Math.max(0, Math.floor(row.used_count))
        : 0;
    const summary = byDay.get(day) ?? {
      quota_day: day,
      total_requests: 0,
      unique_guests: 0,
      ips_at_cap: 0,
    };
    summary.total_requests += used;
    summary.unique_guests += 1;
    if (cap > 0 && used >= cap) summary.ips_at_cap += 1;
    byDay.set(day, summary);
  }
  return [...byDay.values()].sort((a, b) => b.quota_day.localeCompare(a.quota_day));
}

/** First day (UTC `YYYY-MM-DD`) of the trailing `days`-day quota window. */
export function guestQuotaSinceIso(now: Date = new Date(), days = 14): string {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)),
  );
  return start.toISOString().slice(0, 10);
}

export const ADMIN_CHUNK_FILTERS = [
  "all",
  "high_consensus",
  "corroborated",
  "evergreen",
  "weekly_digest",
] as const;
export type AdminChunkFilter = (typeof ADMIN_CHUNK_FILTERS)[number];

export type AdminChunkFilterFields = {
  title?: string | null;
  confidence_tier?: string | null;
  cluster_key?: string | null;
  is_evergreen?: boolean | null;
};

/** Weekly digest chunks are high-consensus rows keyed `digest-<isoYear>-W<ww>-<industry>`. */
export function isWeeklyDigestChunk(chunk: AdminChunkFilterFields): boolean {
  const clusterKey = typeof chunk.cluster_key === "string" ? chunk.cluster_key : "";
  const title = typeof chunk.title === "string" ? chunk.title : "";
  return clusterKey.startsWith("digest-") || title.startsWith("Weekly Industry Digest");
}

export function chunkMatchesAdminFilter(
  chunk: AdminChunkFilterFields,
  filter: AdminChunkFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "weekly_digest") return isWeeklyDigestChunk(chunk);
  if (filter === "evergreen") {
    return chunk.confidence_tier === "evergreen" || chunk.is_evergreen === true;
  }
  return chunk.confidence_tier === filter;
}

export function filterAdminChunks<T extends AdminChunkFilterFields>(
  chunks: readonly T[],
  filter: AdminChunkFilter,
): T[] {
  return chunks.filter((chunk) => chunkMatchesAdminFilter(chunk, filter));
}

/** Memory count for a stored Jarvis Brain payload; null when the payload is unusable. */
export function countBrainMemories(payload: unknown): number | null {
  const brain = normalizeJarvisBrainState(payload);
  return brain ? brain.memories.length : null;
}
