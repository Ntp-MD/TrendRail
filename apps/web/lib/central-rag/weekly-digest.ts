/**
 * Phase 3.3 — Hierarchical RAG weekly digest.
 *
 * Distills recent `high_consensus` / `corroborated` chunks from
 * `central_knowledge_chunks` into compact Weekly Industry Digest chunks
 * (`cluster_key: "digest-YYYY-WW-<industry>"`, `lane: "media"`,
 * `confidence_tier: "high_consensus"`, 90-day TTL), grouped by inferred
 * industry. Each digest summary is budgeted to at most 45% of its source
 * characters, cutting lookback tokens by >= 50%, and every pass finishes by
 * calling `prune_expired_raw_signals()` so raw-signal storage stays bounded.
 * Production uses the Supabase-backed store; offline tests inject a fake one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

import type { CentralChunkSource, CentralKnowledgeChunkInsert } from "./consensus";
import { embedTextLocal, toPgVectorLiteral } from "./embeddings";

export const WEEKLY_DIGEST_TTL_DAYS = 90;
export const WEEKLY_DIGEST_LOOKBACK_DAYS = 7;
export const WEEKLY_DIGEST_LIMIT = 300;
export const WEEKLY_DIGEST_MAX_SOURCES_PER_CHUNK = 6;
export const WEEKLY_DIGEST_MAX_DIGEST_CHARS = 1200;
/** Digest summaries are capped at 45% of source chars (>= 50% token/char reduction). */
export const WEEKLY_DIGEST_MAX_SOURCE_RATIO = 0.45;

export type DigestIndustry =
  | "beauty"
  | "food"
  | "tech"
  | "finance"
  | "ecommerce"
  | "retail"
  | "media"
  | "general";

export const DIGEST_INDUSTRIES: readonly DigestIndustry[] = [
  "beauty",
  "food",
  "tech",
  "finance",
  "ecommerce",
  "retail",
  "media",
  "general",
];

const INDUSTRY_KEYWORDS: Record<Exclude<DigestIndustry, "general">, readonly string[]> = {
  beauty: [
    "beauty",
    "skincare",
    "skin care",
    "cosmetic",
    "makeup",
    "lipstick",
    "serum",
    "เครื่องสำอาง",
    "สกินแคร์",
    "ลิปสติก",
    "เซรั่ม",
    "ความงาม",
  ],
  food: [
    "food",
    "restaurant",
    "bakery",
    "cafe",
    "coffee",
    "recipe",
    "sourdough",
    "ร้านอาหาร",
    "เบเกอรี่",
    "อาหาร",
    "กาแฟ",
    "ขนมปัง",
  ],
  tech: [
    "software",
    "saas",
    "platform",
    "artificial intelligence",
    "ซอฟต์แวร์",
    "เทคโนโลยี",
    "แพลตฟอร์ม",
    "แอปพลิเคชัน",
  ],
  finance: [
    "finance",
    "banking",
    "bank",
    "insurance",
    "investment",
    "fintech",
    "ธนาคาร",
    "ประกัน",
    "การเงิน",
    "การลงทุน",
  ],
  ecommerce: [
    "ecommerce",
    "e-commerce",
    "marketplace",
    "online shopping",
    "online store",
    "อีคอมเมิร์ซ",
    "ช้อปปิ้ง",
    "ตลาดออนไลน์",
    "ขายออนไลน์",
  ],
  retail: ["retail", "ค้าปลีก", "ร้านค้า", "สาขา"],
  media: [
    "media",
    "advertising",
    "marketing",
    "social media",
    "short video",
    "โฆษณา",
    "การตลาด",
    "โซเชียล",
    "วิดีโอสั้น",
  ],
};

/** Minimal recovered `central_knowledge_chunks` row the digest distills from. */
export type DigestSourceChunk = {
  id?: string;
  cluster_key?: string | null;
  clusterKey?: string | null;
  title?: string;
  summary?: string;
  lane?: string;
  confidence_tier?: string;
  confidenceTier?: string;
  source_count?: number;
  raw_signal_count?: number;
  has_tier1_authority?: boolean;
  is_evergreen?: boolean;
  sources?: CentralChunkSource[] | unknown[];
  published_at?: string | null;
  expires_at?: string | null;
};

export type WeeklyDigestStore = {
  listRecentChunks: (options: { since: string; limit: number }) => Promise<DigestSourceChunk[]>;
  upsertChunks: (chunks: CentralKnowledgeChunkInsert[]) => Promise<number>;
  pruneExpiredRawSignals: () => Promise<number>;
};

export type RunWeeklyDigestOptions = {
  store?: WeeklyDigestStore;
  /** Supabase client override; ignored when `store` is provided. */
  client?: SupabaseClient;
  now?: Date | string;
  lookbackDays?: number;
  limit?: number;
};

export type WeeklyDigestResult = {
  ok: boolean;
  checkedAt: string;
  since: string;
  clusterPrefix: string;
  sourceChunks: number;
  industries: number;
  chunksUpserted: number;
  sourceChars: number;
  digestChars: number;
  /** 1 - (digestChars / sourceChars); >= 0.5 on a non-empty pass. */
  reductionRatio: number;
  prunedRawSignals: number;
};

export type BuildWeeklyDigestsOptions = {
  now?: Date | string;
};

export type WeeklyDigestBuild = {
  chunks: CentralKnowledgeChunkInsert[];
  sourceChunkCount: number;
  sourceChars: number;
  digestChars: number;
  reductionRatio: number;
};

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

/** ISO-8601 week date (`isoYear`, `week`) for a date, computed in UTC. */
export function getIsoWeek(date: Date): { isoYear: number; week: number } {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() === 0 ? 7 : target.getUTCDay();
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return { isoYear, week };
}

export function formatDigestClusterKey(date: Date, industry: DigestIndustry): string {
  const { isoYear, week } = getIsoWeek(date);
  return `digest-${isoYear}-W${String(week).padStart(2, "0")}-${industry}`;
}

/** Classify a chunk into a digest industry from its title/summary/cluster text. */
export function inferDigestIndustry(chunk: DigestSourceChunk): DigestIndustry {
  const haystack =
    `${cleanString(chunk.title)} ${cleanString(chunk.summary)} ${cleanString(chunk.cluster_key ?? chunk.clusterKey)}`
      .normalize("NFKC")
      .toLowerCase();
  const order: readonly Exclude<DigestIndustry, "general">[] = [
    "ecommerce",
    "beauty",
    "food",
    "finance",
    "tech",
    "retail",
    "media",
  ];
  for (const industry of order) {
    if (INDUSTRY_KEYWORDS[industry].some((keyword) => haystack.includes(keyword))) {
      return industry;
    }
  }
  return "general";
}

function chunkTier(chunk: DigestSourceChunk): string {
  return cleanString(chunk.confidence_tier) || cleanString(chunk.confidenceTier);
}

function chunkClusterKey(chunk: DigestSourceChunk): string {
  return cleanString(chunk.cluster_key) || cleanString(chunk.clusterKey);
}

/**
 * Distill source chunks into one compact digest chunk per industry. Only
 * `high_consensus` / `corroborated`, non-evergreen, non-digest chunks are
 * used; each digest summary is capped at 45% of its source characters.
 */
export function buildWeeklyDigests(
  chunks: readonly DigestSourceChunk[],
  options: BuildWeeklyDigestsOptions = {},
): WeeklyDigestBuild {
  const now = toNowDate(options.now);
  const usable = (Array.isArray(chunks) ? chunks : []).filter((chunk) => {
    if (!chunk || typeof chunk !== "object") return false;
    const tier = chunkTier(chunk);
    if (tier !== "high_consensus" && tier !== "corroborated") return false;
    if (chunk.is_evergreen === true) return false;
    if (chunkClusterKey(chunk).startsWith("digest-")) return false;
    return cleanString(chunk.title).length > 0 || cleanString(chunk.summary).length > 0;
  });

  const byIndustry = new Map<DigestIndustry, DigestSourceChunk[]>();
  for (const chunk of usable) {
    const industry = inferDigestIndustry(chunk);
    const group = byIndustry.get(industry) ?? [];
    group.push(chunk);
    byIndustry.set(industry, group);
  }

  const expiresAt = new Date(now.getTime() + WEEKLY_DIGEST_TTL_DAYS * 24 * 60 * 60 * 1000);
  const digestChunks: CentralKnowledgeChunkInsert[] = [];
  let sourceChars = 0;

  for (const [industry, group] of [...byIndustry.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const groupChars = group.reduce(
      (sum, chunk) => sum + cleanString(chunk.title).length + cleanString(chunk.summary).length,
      0,
    );
    sourceChars += groupChars;
    const budget = Math.max(
      40,
      Math.min(
        WEEKLY_DIGEST_MAX_DIGEST_CHARS,
        Math.floor(groupChars * WEEKLY_DIGEST_MAX_SOURCE_RATIO),
      ),
    );

    const bullets: string[] = [];
    for (const chunk of group.slice(0, WEEKLY_DIGEST_MAX_SOURCES_PER_CHUNK)) {
      const title = cleanString(chunk.title).slice(0, 80);
      const summary = cleanString(chunk.summary).replace(/\s+/g, " ").slice(0, 160);
      const bullet = summary ? `- ${title}: ${summary}` : `- ${title}`;
      bullets.push(bullet);
    }
    let summary = bullets.join("\n");
    if (summary.length > budget) summary = summary.slice(0, budget).trimEnd();

    const sources: CentralChunkSource[] = [];
    const seenUrls = new Set<string>();
    for (const chunk of group) {
      const chunkSources = Array.isArray(chunk.sources) ? chunk.sources : [];
      for (const source of chunkSources as CentralChunkSource[]) {
        const url = cleanString(source?.url);
        if (!url || seenUrls.has(url)) continue;
        seenUrls.add(url);
        sources.push({
          title: cleanString(source.title) || url,
          url,
          source_domain: cleanString(source.source_domain) || "unknown",
          source_tier: typeof source.source_tier === "number" ? source.source_tier : 3,
          published_at: source.published_at ?? chunk.published_at ?? null,
        });
        if (sources.length >= 12) break;
      }
      if (sources.length >= 12) break;
    }

    const domains = new Set(sources.map((source) => source.source_domain));
    const { isoYear, week } = getIsoWeek(now);
    const title = `Weekly Industry Digest — ${industry} (${isoYear}-W${String(week).padStart(2, "0")})`;
    digestChunks.push({
      cluster_key: formatDigestClusterKey(now, industry),
      title,
      summary,
      lane: "media",
      confidence_tier: "high_consensus",
      source_count: Math.max(1, domains.size > 0 ? domains.size : group.length),
      raw_signal_count: Math.max(
        1,
        group.reduce(
          (sum, chunk) =>
            sum +
            (typeof chunk.raw_signal_count === "number" && chunk.raw_signal_count > 0
              ? chunk.raw_signal_count
              : 1),
          0,
        ),
      ),
      pr_collapsed_count: 0,
      has_tier1_authority: group.some((chunk) => chunk.has_tier1_authority === true),
      is_evergreen: false,
      sources,
      evidence_ids: group
        .map((chunk) => cleanString(chunk.id))
        .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
      embedding: embedTextLocal(`${title} ${summary}`),
      published_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      updated_at: now.toISOString(),
    });
  }

  const digestChars = digestChunks.reduce((sum, chunk) => sum + chunk.summary.length, 0);
  return {
    chunks: digestChunks,
    sourceChunkCount: usable.length,
    sourceChars,
    digestChars,
    reductionRatio: sourceChars > 0 ? 1 - digestChars / sourceChars : 0,
  };
}

export function buildWeeklyDigestChunks(
  chunks: readonly DigestSourceChunk[],
  options: BuildWeeklyDigestsOptions = {},
): CentralKnowledgeChunkInsert[] {
  return buildWeeklyDigests(chunks, options).chunks;
}

/** Supabase-backed store used in production (service role via `supabaseAdmin`). */
export function createSupabaseWeeklyDigestStore(
  db: SupabaseClient = supabaseAdmin(),
): WeeklyDigestStore {
  return {
    async listRecentChunks({ since, limit }) {
      const { data, error } = await db
        .from("central_knowledge_chunks")
        .select("*")
        .in("confidence_tier", ["high_consensus", "corroborated"])
        .eq("is_evergreen", false)
        .gte("published_at", since)
        .order("published_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`list recent central_knowledge_chunks: ${error.message}`);
      return (data ?? []) as DigestSourceChunk[];
    },
    async upsertChunks(chunks) {
      if (chunks.length === 0) return 0;
      const rows = chunks.map((chunk) => ({
        ...chunk,
        embedding: toPgVectorLiteral(chunk.embedding),
      }));
      const { data, error } = await db
        .from("central_knowledge_chunks")
        .upsert(rows, { onConflict: "cluster_key" })
        .select("cluster_key");
      if (error) throw new Error(`upsert weekly digest chunks: ${error.message}`);
      return Array.isArray(data) ? data.length : rows.length;
    },
    async pruneExpiredRawSignals() {
      const { data, error } = await db.rpc("prune_expired_raw_signals");
      if (error) throw new Error(`prune_expired_raw_signals: ${error.message}`);
      const count = typeof data === "number" ? data : Number(data);
      return Number.isFinite(count) ? count : 0;
    },
  };
}

/**
 * Run one weekly pass: distill the lookback window into per-industry digest
 * chunks, upsert them, then prune expired raw signals to keep storage (and
 * future lookback tokens) bounded.
 */
export async function runWeeklyDigest(
  options: RunWeeklyDigestOptions = {},
): Promise<WeeklyDigestResult> {
  const now = toNowDate(options.now);
  const lookbackDays = options.lookbackDays ?? WEEKLY_DIGEST_LOOKBACK_DAYS;
  const limit = options.limit ?? WEEKLY_DIGEST_LIMIT;
  const since = new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000);
  const store = options.store ?? createSupabaseWeeklyDigestStore(options.client ?? supabaseAdmin());

  const sourceChunks = await store.listRecentChunks({ since: since.toISOString(), limit });
  const build = buildWeeklyDigests(sourceChunks, { now });
  const chunksUpserted = build.chunks.length > 0 ? await store.upsertChunks(build.chunks) : 0;

  let prunedRawSignals = 0;
  let pruneFailed = false;
  try {
    prunedRawSignals = await store.pruneExpiredRawSignals();
  } catch {
    prunedRawSignals = 0;
    pruneFailed = true;
  }

  const { isoYear, week } = getIsoWeek(now);
  return {
    ok: !pruneFailed,
    checkedAt: now.toISOString(),
    since: since.toISOString(),
    clusterPrefix: `digest-${isoYear}-W${String(week).padStart(2, "0")}-`,
    sourceChunks: build.sourceChunkCount,
    industries: build.chunks.length,
    chunksUpserted,
    sourceChars: build.sourceChars,
    digestChars: build.digestChars,
    reductionRatio: build.reductionRatio,
    prunedRawSignals,
  };
}
