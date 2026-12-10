/**
 * Anonymized Crowd-Trend Index (Phase 4.2).
 *
 * Aggregates workspace topic samples into k-anonymous trend cards for
 * `central_knowledge_chunks`. Interest is counted per category across
 * *distinct* workspace ids, and any category backed by fewer than
 * `minWorkspaces` distinct workspaces (default k = 10) is strictly
 * suppressed — it produces no chunk at all. Published cards
 * (`cluster_key: "crowd-index-YYYY-MM-<category>"`, `lane: "authority"`,
 * `confidence_tier: "high_consensus"`, 30-day TTL) carry only the category
 * slug and aggregate counts: no workspace id, brand name, or other PII from
 * a sample is ever copied into a card.
 *
 * Production uses the Supabase-backed store in `runCrowdTrendIndex`;
 * offline tests inject a fake store.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { CentralKnowledgeChunkInsert } from "@/lib/central-rag/consensus";
import { embedTextLocal, toPgVectorLiteral } from "@/lib/central-rag/embeddings";
import { supabaseAdmin } from "@/lib/supabase/server";

export const DEFAULT_CROWD_MIN_WORKSPACES = 10;
export const CROWD_INDEX_TTL_DAYS = 30;
export const CROWD_INDEX_LANE = "authority" as const;
export const CROWD_INDEX_CONFIDENCE_TIER = "high_consensus" as const;

export type WorkspaceTopicSample = {
  workspaceId?: string;
  workspace_id?: string;
  workspace?: string | { id?: string; workspaceId?: string; workspace_id?: string };
  category?: string;
  industry?: string;
  categoryName?: string;
  category_name?: string;
  sector?: string;
  topic?: string;
  keyword?: string;
  interest?: string;
  title?: string;
  brand?: string;
  brandName?: string;
  businessName?: string;
  business_name?: string;
  companyName?: string;
  competitor?: string;
  competitorName?: string;
  name?: string;
  [key: string]: unknown;
};

export type BuildCrowdTrendIndexOptions = {
  /** Minimum distinct workspaces required to publish a category (k). */
  minWorkspaces?: number;
  /** Alias for `minWorkspaces`. */
  k?: number;
  now?: Date | string;
  ttlDays?: number;
};

export type CrowdTrendCategoryStat = {
  category: string;
  cluster_key: string | null;
  workspaceCount: number;
  sampleCount: number;
  published: boolean;
};

export type CrowdTrendIndexResult = {
  period: string;
  generatedAt: string;
  minWorkspaces: number;
  ttlDays: number;
  chunks: CentralKnowledgeChunkInsert[];
  cards: CentralKnowledgeChunkInsert[];
  trends: CrowdTrendCategoryStat[];
  publishedCategories: string[];
  suppressedCategories: string[];
  suppressed: CrowdTrendCategoryStat[];
  publishedCount: number;
  chunkCount: number;
  suppressedCount: number;
  sourceSamples: number;
  totalSamples: number;
  distinctWorkspaces: number;
  workspaceCount: number;
};

export type CrowdIndexStore = {
  listTopicSamples: () => Promise<WorkspaceTopicSample[]>;
  upsertChunks: (chunks: CentralKnowledgeChunkInsert[]) => Promise<number>;
};

export type RunCrowdTrendIndexOptions = BuildCrowdTrendIndexOptions & {
  store?: CrowdIndexStore;
  client?: SupabaseClient;
  limit?: number;
};

export type RunCrowdTrendIndexResult = {
  ok: boolean;
  checkedAt: string;
  period: string;
  minWorkspaces: number;
  sourceSamples: number;
  distinctWorkspaces: number;
  published: number;
  suppressed: number;
  chunksUpserted: number;
};

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

export function formatCrowdIndexPeriod(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function slugifyCrowdCategory(category: string): string {
  const slug = category
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "general";
}

export function formatCrowdIndexClusterKey(date: Date, category: string): string {
  return `crowd-index-${formatCrowdIndexPeriod(date)}-${slugifyCrowdCategory(category)}`;
}

const CATEGORY_KEYWORDS: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    "ecommerce",
    ["ecommerce", "e-commerce", "marketplace", "online shopping", "online store", "ขายออนไลน์"],
  ],
  [
    "beauty",
    ["beauty", "skincare", "skin care", "cosmetic", "makeup", "serum", "เครื่องสำอาง", "สกินแคร์"],
  ],
  ["food", ["food", "restaurant", "bakery", "cafe", "coffee", "recipe", "อาหาร", "เบเกอรี่", "คาเฟ่"]],
  ["fitness", ["fitness", "gym", "workout", "ยิม", "ออกกำลังกาย"]],
  ["fashion", ["fashion", "apparel", "clothing", "sneaker", "เสื้อผ้า", "แฟชั่น"]],
  [
    "finance",
    ["finance", "banking", "bank", "insurance", "investment", "ธนาคาร", "ประกัน", "การเงิน"],
  ],
  ["tech", ["software", "saas", "platform", "artificial intelligence", "ซอฟต์แวร์", "เทคโนโลยี"]],
  ["health", ["clinic", "hospital", "wellness", "medical", "คลินิก", "สุขภาพ"]],
  ["travel", ["travel", "tourism", "hotel", "ท่องเที่ยว", "โรงแรม"]],
  ["real-estate", ["property", "condominium", "real estate", "อสังหาริมทรัพย์", "คอนโด"]],
  ["education", ["school", "course", "tutoring", "education", "โรงเรียน", "คอร์สเรียน"]],
  ["retail", ["retail", "ค้าปลีก", "ร้านค้า"]],
  ["media", ["media", "advertising", "marketing", "social media", "โฆษณา", "การตลาด"]],
];

/** Infer a generic category from free topic text (brand names never survive). */
export function inferCrowdCategory(text: string): string {
  const haystack = text.normalize("NFKC").toLowerCase();
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => haystack.includes(keyword))) return category;
  }
  return "general";
}

function sampleWorkspaceId(sample: WorkspaceTopicSample): string {
  const nested = sample.workspace && typeof sample.workspace === "object" ? sample.workspace : null;
  return (
    cleanString(sample.workspaceId) ||
    cleanString(sample.workspace_id) ||
    cleanString(nested?.workspaceId) ||
    cleanString(nested?.workspace_id) ||
    cleanString(nested?.id) ||
    cleanString(sample.workspace)
  );
}

function explicitCategory(sample: WorkspaceTopicSample): string {
  return (
    cleanString(sample.category) ||
    cleanString(sample.industry) ||
    cleanString(sample.categoryName) ||
    cleanString(sample.category_name) ||
    cleanString(sample.sector)
  );
}

function sampleCategory(sample: WorkspaceTopicSample): string {
  const explicit = explicitCategory(sample);
  if (explicit) return slugifyCrowdCategory(explicit);
  const text = [
    cleanString(sample.topic),
    cleanString(sample.keyword),
    cleanString(sample.interest),
    cleanString(sample.title),
  ]
    .filter(Boolean)
    .join(" ");
  return text ? inferCrowdCategory(text) : "general";
}

const BRAND_LIKE_FIELDS = ["brand", "brandName", "businessName", "business_name", "companyName"];

/** Raw strings from samples that must never appear in a published card. */
export function collectForbiddenPii(samples: readonly WorkspaceTopicSample[]): {
  raw: string[];
  slugs: Set<string>;
} {
  const raw: string[] = [];
  const slugs = new Set<string>();
  for (const sample of samples) {
    if (!sample || typeof sample !== "object") continue;
    const values = [
      sampleWorkspaceId(sample),
      ...BRAND_LIKE_FIELDS.map((field) => cleanString(sample[field])),
      cleanString(sample.competitor),
      cleanString(sample.competitorName),
      cleanString(sample.name),
    ];
    for (const value of values) {
      if (value.length >= 3) {
        raw.push(value);
        slugs.add(slugifyCrowdCategory(value));
      }
    }
  }
  return { raw: [...new Set(raw)], slugs };
}

/** True when serialized output contains any sampled workspace id or brand string. */
export function containsForbiddenPii(
  output: unknown,
  samples: readonly WorkspaceTopicSample[],
): boolean {
  const serialized = JSON.stringify(output ?? "").toLowerCase();
  return collectForbiddenPii(samples).raw.some((value) => serialized.includes(value.toLowerCase()));
}

function resolveMinWorkspaces(options: BuildCrowdTrendIndexOptions): number {
  const candidate = options.minWorkspaces ?? options.k ?? DEFAULT_CROWD_MIN_WORKSPACES;
  return Number.isFinite(candidate) && candidate >= 1
    ? Math.floor(candidate)
    : DEFAULT_CROWD_MIN_WORKSPACES;
}

/**
 * Aggregate topic samples into k-anonymous trend cards. A category is
 * published only when at least `minWorkspaces` (default 10) *distinct*
 * workspaces track it; below k it is suppressed entirely. Cards contain no
 * workspace ids, brand names, or sample text — a category whose slug would
 * collide with a sampled brand slug is remapped to `general`.
 */
export function buildCrowdTrendIndex(
  workspaceTopicSamples: readonly WorkspaceTopicSample[] | null | undefined,
  options: BuildCrowdTrendIndexOptions = {},
): CrowdTrendIndexResult {
  const now = toNowDate(options.now);
  const minWorkspaces = resolveMinWorkspaces(options);
  const ttlDays = options.ttlDays ?? CROWD_INDEX_TTL_DAYS;
  const period = formatCrowdIndexPeriod(now);
  const samples = (Array.isArray(workspaceTopicSamples) ? workspaceTopicSamples : []).filter(
    (sample) => sample && typeof sample === "object" && sampleWorkspaceId(sample).length > 0,
  );

  const forbidden = collectForbiddenPii(samples);
  const byCategory = new Map<string, { workspaces: Set<string>; sampleCount: number }>();
  const allWorkspaces = new Set<string>();
  for (const sample of samples) {
    const workspaceId = sampleWorkspaceId(sample);
    allWorkspaces.add(workspaceId);
    let category = sampleCategory(sample);
    if (forbidden.slugs.has(category)) category = "general";
    const bucket = byCategory.get(category) ?? { workspaces: new Set<string>(), sampleCount: 0 };
    bucket.workspaces.add(workspaceId);
    bucket.sampleCount += 1;
    byCategory.set(category, bucket);
  }

  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const chunks: CentralKnowledgeChunkInsert[] = [];
  const trends: CrowdTrendCategoryStat[] = [];
  const suppressed: CrowdTrendCategoryStat[] = [];

  for (const category of [...byCategory.keys()].sort()) {
    const bucket = byCategory.get(category) as { workspaces: Set<string>; sampleCount: number };
    const workspaceCount = bucket.workspaces.size;
    // k-anonymity gate: strictly suppress anything below k distinct workspaces.
    if (workspaceCount < minWorkspaces) {
      suppressed.push({
        category,
        cluster_key: null,
        workspaceCount,
        sampleCount: bucket.sampleCount,
        published: false,
      });
      continue;
    }
    const clusterKey = formatCrowdIndexClusterKey(now, category);
    const title = `Crowd Trend Index — ${category} (${period})`;
    const summary =
      `${workspaceCount} workspaces are tracking ${category} topics in ${period}. ` +
      `This k-anonymous aggregate requires at least ${minWorkspaces} distinct workspaces ` +
      "and identifies no individual workspace, brand, or account.";
    const chunk: CentralKnowledgeChunkInsert = {
      cluster_key: clusterKey,
      title,
      summary,
      lane: CROWD_INDEX_LANE,
      confidence_tier: CROWD_INDEX_CONFIDENCE_TIER,
      source_count: workspaceCount,
      raw_signal_count: Math.max(1, bucket.sampleCount),
      pr_collapsed_count: 0,
      has_tier1_authority: false,
      is_evergreen: false,
      sources: [],
      evidence_ids: [],
      embedding: embedTextLocal(`${title} ${summary}`),
      published_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      updated_at: now.toISOString(),
    };
    if (containsForbiddenPii(chunk, samples)) continue;
    chunks.push(chunk);
    trends.push({
      category,
      cluster_key: clusterKey,
      workspaceCount,
      sampleCount: bucket.sampleCount,
      published: true,
    });
  }

  chunks.sort((a, b) => a.cluster_key.localeCompare(b.cluster_key));

  return {
    period,
    generatedAt: now.toISOString(),
    minWorkspaces,
    ttlDays,
    chunks,
    cards: chunks,
    trends,
    publishedCategories: trends.map((trend) => trend.category),
    suppressedCategories: suppressed.map((entry) => entry.category),
    suppressed,
    publishedCount: chunks.length,
    chunkCount: chunks.length,
    suppressedCount: suppressed.length,
    sourceSamples: samples.length,
    totalSamples: samples.length,
    distinctWorkspaces: allWorkspaces.size,
    workspaceCount: allWorkspaces.size,
  };
}

export function buildCrowdTrendChunks(
  workspaceTopicSamples: readonly WorkspaceTopicSample[] | null | undefined,
  options: BuildCrowdTrendIndexOptions = {},
): CentralKnowledgeChunkInsert[] {
  return buildCrowdTrendIndex(workspaceTopicSamples, options).chunks;
}

type KnowledgeRow = {
  workspace_id?: string;
  source_name?: string;
  metadata?: Record<string, unknown> | null;
};
type ProfileRow = { workspace_id?: string; keywords?: string[] | null };

/** Supabase-backed store used by the production cron (service role). */
export function createSupabaseCrowdIndexStore(
  db: SupabaseClient = supabaseAdmin(),
  options: { limit?: number } = {},
): CrowdIndexStore {
  const limit = options.limit ?? 1000;
  return {
    async listTopicSamples() {
      const samples: WorkspaceTopicSample[] = [];
      const { data: knowledge, error: knowledgeError } = await db
        .from("workspace_knowledge_chunks")
        .select("workspace_id,source_name,metadata")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (knowledgeError) throw new Error(`list workspace topics: ${knowledgeError.message}`);
      for (const row of (knowledge ?? []) as KnowledgeRow[]) {
        const metadata = row.metadata ?? {};
        samples.push({
          workspaceId: row.workspace_id,
          category: cleanString(metadata.category) || cleanString(metadata.industry),
          topic: cleanString(metadata.topic) || row.source_name,
        });
      }
      const { data: profiles, error: profileError } = await db
        .from("profiles")
        .select("workspace_id,keywords")
        .limit(limit);
      if (profileError) throw new Error(`list profile topics: ${profileError.message}`);
      for (const row of (profiles ?? []) as ProfileRow[]) {
        for (const keyword of row.keywords ?? []) {
          if (cleanString(keyword)) samples.push({ workspaceId: row.workspace_id, topic: keyword });
        }
      }
      return samples;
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
      if (error) throw new Error(`upsert crowd trend chunks: ${error.message}`);
      return Array.isArray(data) ? data.length : rows.length;
    },
  };
}

/**
 * One crowd-index pass: sample workspace topics, build the k-anonymous
 * index (suppressing every category below k distinct workspaces), and
 * upsert the published cards into `central_knowledge_chunks`.
 */
export async function runCrowdTrendIndex(
  options: RunCrowdTrendIndexOptions = {},
): Promise<RunCrowdTrendIndexResult> {
  const now = toNowDate(options.now);
  const store =
    options.store ??
    createSupabaseCrowdIndexStore(options.client ?? supabaseAdmin(), {
      limit: options.limit,
    });
  const samples = await store.listTopicSamples();
  const index = buildCrowdTrendIndex(samples, {
    minWorkspaces: options.minWorkspaces ?? options.k,
    now,
    ttlDays: options.ttlDays,
  });
  const chunksUpserted = index.chunks.length > 0 ? await store.upsertChunks(index.chunks) : 0;
  return {
    ok: true,
    checkedAt: now.toISOString(),
    period: index.period,
    minWorkspaces: index.minWorkspaces,
    sourceSamples: index.sourceSamples,
    distinctWorkspaces: index.distinctWorkspaces,
    published: index.publishedCount,
    suppressed: index.suppressedCount,
    chunksUpserted,
  };
}
