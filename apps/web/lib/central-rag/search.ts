/**
 * Hybrid central search (Phase 1.3).
 *
 * Production search embeds the query and calls the `search_central_knowledge`
 * RPC, which blends pgvector cosine distance (0.6) with pg_trgm / ILIKE /
 * full-text lexical signals (0.4) and multiplies by an exponential freshness
 * weight with a 14-day half-life (evergreen chunks exempt). When fewer than
 * `limit` promoted chunks match and `includeEmerging` is set, labeled
 * single-source `emerging` hits from `raw_signals` are appended.
 *
 * `computeFreshnessWeight` and `rankCentralChunks` are pure offline mirrors
 * of the SQL scoring, used by tests (and any in-memory caller) without a
 * database or network.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

import type { CentralChunkSource } from "./consensus";
import { cosineSimilarity, embedTexts, toPgVectorLiteral } from "./embeddings";
import { expandCentralQuery } from "./query-expansion";

export const DEFAULT_SEARCH_LIMIT = 8;
export const DEFAULT_HALF_LIFE_DAYS = 14;
export const MIN_SEMANTIC_SCORE = 0.05;
/** Emerging hits below this semantic score are dropped unless the query appears verbatim. */
export const EMERGING_MIN_SEMANTIC_SCORE = 0.08;
export const EMERGING_LABEL = "Single-source emerging signal";

type TimeLike = Date | string | number | null | undefined;

/** A chunk row enough for offline ranking (DB snake_case or camelCase fields). */
export type CentralSearchChunk = {
  id?: string;
  cluster_key?: string | null;
  clusterKey?: string | null;
  title?: string;
  summary?: string;
  lane?: string;
  confidence_tier?: string;
  confidenceTier?: string;
  source_count?: number;
  sourceCount?: number;
  has_tier1_authority?: boolean;
  hasTier1Authority?: boolean;
  is_evergreen?: boolean;
  isEvergreen?: boolean;
  sources?: CentralChunkSource[] | unknown[];
  published_at?: TimeLike;
  publishedAt?: TimeLike;
  expires_at?: TimeLike;
  expiresAt?: TimeLike;
  embedding?: readonly number[] | string | null;
};

export type RankedCentralChunk<T extends CentralSearchChunk = CentralSearchChunk> = T & {
  semantic_score: number;
  freshness_weight: number;
  final_score: number;
};

export type RankCentralChunksOptions = {
  limit?: number;
  halfLifeDays?: number;
  now?: Date | string;
  minSemanticScore?: number;
};

/** One row returned by `search_central_knowledge`, plus labeled emerging hits. */
export type CentralSearchResult = {
  id: string;
  cluster_key: string | null;
  title: string;
  summary: string;
  lane: string;
  confidence_tier: string;
  source_count: number;
  has_tier1_authority: boolean;
  is_evergreen: boolean;
  sources: CentralChunkSource[] | unknown[];
  published_at: string | null;
  semantic_score: number;
  freshness_weight: number;
  final_score: number;
  kind: "promoted" | "emerging";
  label: string;
  is_emerging: boolean;
};

export type SearchCentralKnowledgeOptions = {
  limit?: number;
  halfLifeDays?: number;
  includeEmerging?: boolean;
  now?: Date | string;
  /** Supabase client override; defaults to the service-role admin client. */
  client?: SupabaseClient;
  /** Alias for `client`. */
  db?: SupabaseClient;
  /** Injectable embedder (offline tests); defaults to `embedTexts`. */
  embedder?: (texts: string[]) => Promise<number[][]> | number[][];
  /** Passed to `embedTexts` when no `embedder` is injected; default false (local). */
  preferRemote?: boolean;
};

function toTimeMs(value: TimeLike): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

function finiteNumber(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Exponential time-decay weight mirroring the SQL freshness expression:
 * evergreen chunks always weigh 1.0; otherwise `exp(-ln(2) * ageDays /
 * halfLife)` with the half-life floored at 1 (SQL `greatest(..., 1.0)`).
 * Future-dated chunks weigh 1.0; an unparseable date weighs 0.
 */
export function computeFreshnessWeight(
  publishedAt: TimeLike,
  isEvergreen: boolean,
  now: Date | string = new Date(),
  halfLifeDays: number = DEFAULT_HALF_LIFE_DAYS,
): number {
  if (isEvergreen) return 1;
  const publishedMs = toTimeMs(publishedAt);
  if (!Number.isFinite(publishedMs)) return 0;
  const nowMs = toTimeMs(now);
  const referenceMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const ageDays = Math.max(0, (referenceMs - publishedMs) / 86_400_000);
  const halfLife = Number.isFinite(halfLifeDays) ? Math.max(halfLifeDays, 1) : 1;
  return Math.exp((-Math.LN2 * ageDays) / halfLife);
}

function parseEmbedding(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((entry) => {
      const number = typeof entry === "number" ? entry : Number(entry);
      return Number.isFinite(number) ? number : 0;
    });
  }
  if (typeof value === "string") {
    const numbers = value.match(/[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) ?? [];
    return numbers.map((entry) => Number(entry));
  }
  return [];
}

function tokenizeWords(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** pg_trgm-style similarity: Jaccard over padded per-word character trigrams. */
function trigramSimilarity(a: string, b: string): number {
  const trigramsOf = (value: string): Set<string> => {
    const trigrams = new Set<string>();
    for (const word of tokenizeWords(value)) {
      const padded = `  ${word} `;
      const chars = Array.from(padded);
      for (let index = 0; index + 3 <= chars.length; index += 1) {
        trigrams.add(chars.slice(index, index + 3).join(""));
      }
    }
    return trigrams;
  };
  const setA = trigramsOf(a);
  const setB = trigramsOf(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const trigram of setA) {
    if (setB.has(trigram)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Offline lexical score mirroring the SQL: average of the pg_trgm similarity,
 * the ILIKE substring hit, and the `plainto_tsquery('simple', ...)` hit
 * (all query tokens present in the document).
 */
function lexicalScore(query: string, title: string, summary: string): number {
  const cleanQuery = cleanString(query);
  if (!cleanQuery) return 0;
  const lowerQuery = cleanQuery.toLowerCase();
  const documentText = `${title} ${summary}`;
  const trgm = Math.max(
    trigramSimilarity(cleanQuery, title),
    trigramSimilarity(cleanQuery, documentText),
  );
  const ilike =
    title.toLowerCase().includes(lowerQuery) || summary.toLowerCase().includes(lowerQuery) ? 1 : 0;
  const documentTokens = new Set(tokenizeWords(documentText));
  const queryTokens = [...new Set(tokenizeWords(cleanQuery))];
  const tsquery =
    queryTokens.length > 0 && queryTokens.every((token) => documentTokens.has(token)) ? 1 : 0;
  return (trgm + ilike + tsquery) / 3;
}

function chunkIsEvergreen(chunk: CentralSearchChunk): boolean {
  if (typeof chunk.is_evergreen === "boolean") return chunk.is_evergreen;
  if (typeof chunk.isEvergreen === "boolean") return chunk.isEvergreen;
  return chunk.confidence_tier === "evergreen" || chunk.confidenceTier === "evergreen";
}

/**
 * Rank chunks offline with the same scoring as `search_central_knowledge`:
 * `semantic = 0.6 * vector + 0.4 * lexical`, `final = semantic * freshness`.
 * Expired non-evergreen chunks and chunks at/below the semantic floor are
 * excluded; ordering is final score desc, then newest first.
 */
export function rankCentralChunks<T extends CentralSearchChunk>(
  chunks: readonly T[],
  query: string,
  queryEmbedding: readonly number[] | string | null | undefined,
  options: RankCentralChunksOptions | number = {},
): RankedCentralChunk<T>[] {
  const opts: RankCentralChunksOptions = typeof options === "number" ? { limit: options } : options;
  const nowMs = toTimeMs(opts.now ?? new Date());
  const referenceNow = Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
  const limit =
    opts.limit === undefined
      ? DEFAULT_SEARCH_LIMIT
      : Number.isFinite(opts.limit)
        ? Math.max(0, Math.trunc(opts.limit))
        : DEFAULT_SEARCH_LIMIT;
  const halfLifeDays = opts.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS;
  const minSemanticScore = opts.minSemanticScore ?? MIN_SEMANTIC_SCORE;
  const queryVector = parseEmbedding(queryEmbedding);

  const scored: RankedCentralChunk<T>[] = [];
  for (const chunk of Array.isArray(chunks) ? chunks : []) {
    if (!chunk || typeof chunk !== "object") continue;
    const evergreen = chunkIsEvergreen(chunk);
    const expiresAt = chunk.expires_at ?? chunk.expiresAt;
    const expiresMs = toTimeMs(expiresAt);
    if (!evergreen && Number.isFinite(expiresMs) && expiresMs <= referenceNow.getTime()) {
      continue;
    }

    const title = cleanString(chunk.title);
    const summary = cleanString(chunk.summary);
    const vectorScore =
      queryVector.length > 0
        ? Math.max(0, Math.min(1, cosineSimilarity(parseEmbedding(chunk.embedding), queryVector)))
        : 0;
    const semanticScore = 0.6 * vectorScore + 0.4 * lexicalScore(query, title, summary);
    if (!(semanticScore > minSemanticScore)) continue;

    const freshnessWeight = computeFreshnessWeight(
      chunk.published_at ?? chunk.publishedAt ?? null,
      evergreen,
      referenceNow,
      halfLifeDays,
    );
    scored.push({
      ...chunk,
      semantic_score: semanticScore,
      freshness_weight: freshnessWeight,
      final_score: semanticScore * freshnessWeight,
    });
  }

  scored.sort((a, b) => {
    if (b.final_score !== a.final_score) return b.final_score - a.final_score;
    const timeA = toTimeMs(a.published_at ?? a.publishedAt ?? null);
    const timeB = toTimeMs(b.published_at ?? b.publishedAt ?? null);
    const publishedA = Number.isFinite(timeA) ? timeA : Number.NEGATIVE_INFINITY;
    const publishedB = Number.isFinite(timeB) ? timeB : Number.NEGATIVE_INFINITY;
    return publishedB - publishedA;
  });
  return scored.slice(0, limit);
}

function publishedAtIso(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  return null;
}

function promotedLabel(confidenceTier: string): string {
  if (confidenceTier === "high_consensus") return "Verified Market Consensus";
  if (confidenceTier === "evergreen") return "Evergreen";
  return "Corroborated";
}

function normalizePromotedRow(row: Record<string, unknown>): CentralSearchResult {
  const confidenceTier =
    cleanString(row.confidence_tier) || cleanString(row.confidenceTier) || "corroborated";
  const semanticScore = finiteNumber(row.semantic_score ?? row.semanticScore, 0);
  const freshnessWeight = finiteNumber(row.freshness_weight ?? row.freshnessWeight, 1);
  const finalScore = finiteNumber(
    row.final_score ?? row.finalScore,
    semanticScore * freshnessWeight,
  );
  const evergreen =
    row.is_evergreen === true || row.isEvergreen === true || confidenceTier === "evergreen";
  return {
    id: cleanString(row.id),
    cluster_key:
      typeof row.cluster_key === "string"
        ? row.cluster_key
        : typeof row.clusterKey === "string"
          ? row.clusterKey
          : null,
    title: cleanString(row.title),
    summary: cleanString(row.summary),
    lane: cleanString(row.lane) || "media",
    confidence_tier: confidenceTier,
    source_count: Math.max(0, Math.trunc(finiteNumber(row.source_count ?? row.sourceCount, 0))),
    has_tier1_authority: row.has_tier1_authority === true || row.hasTier1Authority === true,
    is_evergreen: evergreen,
    sources: Array.isArray(row.sources) ? (row.sources as CentralChunkSource[]) : [],
    published_at: publishedAtIso(row.published_at ?? row.publishedAt),
    semantic_score: semanticScore,
    freshness_weight: freshnessWeight,
    final_score: finalScore,
    kind: "promoted",
    label: promotedLabel(confidenceTier),
    is_emerging: false,
  };
}

type EmergingRow = Record<string, unknown>;

function normalizeEmergingRow(
  row: EmergingRow,
  query: string,
  now: Date,
  halfLifeDays: number,
): CentralSearchResult {
  const title = cleanString(row.title);
  const summary = cleanString(row.summary);
  const url = cleanString(row.canonical_url) || cleanString(row.url);
  const sourceDomain = cleanString(row.source_domain);
  const sourceTier = Math.trunc(finiteNumber(row.source_tier ?? row.sourceTier, 3));
  const publishedAt = publishedAtIso(row.published_at ?? row.publishedAt ?? row.ingested_at);
  const lexical = lexicalScore(query, title, summary);
  const semanticScore = 0.4 * lexical;
  const freshnessWeight = computeFreshnessWeight(publishedAt, false, now, halfLifeDays);
  return {
    id: cleanString(row.id),
    cluster_key: typeof row.cluster_key === "string" ? row.cluster_key : null,
    title,
    summary,
    lane: cleanString(row.lane) || "media",
    confidence_tier: "emerging",
    source_count: 1,
    has_tier1_authority: sourceTier === 1,
    is_evergreen: false,
    sources: url
      ? [
          {
            title: title || url,
            url,
            source_domain: sourceDomain,
            source_tier: sourceTier,
            published_at: publishedAt,
          },
        ]
      : [],
    published_at: publishedAt,
    semantic_score: semanticScore,
    freshness_weight: freshnessWeight,
    final_score: semanticScore * freshnessWeight,
    kind: "emerging",
    label: EMERGING_LABEL,
    is_emerging: true,
  };
}

/** True when the trimmed query appears verbatim (case-insensitive) in title or summary. */
export function hasDirectSubstringMatch(query: string, title: string, summary: string): boolean {
  const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (!needle) return false;
  return `${title ?? ""} ${summary ?? ""}`.toLowerCase().includes(needle);
}

export type FetchEmergingSignalsOptions = {
  limit?: number;
  now?: Date | string;
  halfLifeDays?: number;
};

/**
 * Fetch labeled single-source `emerging` signals relevant to `query`.
 * Unrelated rows are filtered out: a hit must reach
 * `EMERGING_MIN_SEMANTIC_SCORE` (0.08) or contain the query as a direct
 * substring. Best-effort: database errors yield an empty list.
 */
export async function fetchEmergingSignals(
  db: SupabaseClient,
  query: string,
  options: FetchEmergingSignalsOptions = {},
): Promise<CentralSearchResult[]> {
  const cleanQuery = typeof query === "string" ? query.trim() : "";
  if (!cleanQuery) return [];
  const limit =
    options.limit === undefined
      ? DEFAULT_SEARCH_LIMIT
      : Number.isFinite(options.limit)
        ? Math.max(0, Math.trunc(options.limit))
        : DEFAULT_SEARCH_LIMIT;
  if (limit <= 0) return [];
  const halfLifeDays = options.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS;
  const nowMs = toTimeMs(options.now ?? new Date());
  const now = Number.isFinite(nowMs) ? new Date(nowMs) : new Date();

  const { data, error } = await db
    .from("raw_signals")
    .select(
      "id, cluster_key, consensus_tier, title, summary, lane, source_domain, source_tier, canonical_url, url, published_at, ingested_at",
    )
    .eq("consensus_tier", "emerging")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error || !Array.isArray(data)) return [];

  return (data as EmergingRow[])
    .map((row) => normalizeEmergingRow(row ?? {}, cleanQuery, now, halfLifeDays))
    .filter(
      (row) =>
        row.semantic_score >= EMERGING_MIN_SEMANTIC_SCORE ||
        hasDirectSubstringMatch(cleanQuery, row.title, row.summary),
    );
}

/**
 * Search promoted central knowledge via the hybrid RPC, optionally appending
 * labeled single-source emerging hits from `raw_signals` when fewer than
 * `limit` promoted hits were found.
 */
export async function searchCentralKnowledge(
  query: string,
  options: SearchCentralKnowledgeOptions = {},
): Promise<CentralSearchResult[]> {
  const cleanQuery = typeof query === "string" ? query.trim() : "";
  if (!cleanQuery) return [];

  const limit =
    options.limit === undefined
      ? DEFAULT_SEARCH_LIMIT
      : Number.isFinite(options.limit)
        ? Math.max(1, Math.trunc(options.limit))
        : DEFAULT_SEARCH_LIMIT;
  const halfLifeDays = options.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS;
  const nowMs = toTimeMs(options.now ?? new Date());
  const now = Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
  const db = options.client ?? options.db ?? supabaseAdmin();

  // Expanded (Thai <-> English glossary) query drives embedding and the
  // RPC lexical matching (`p_query`); the original `cleanQuery` is kept
  // for emerging-signal matching and any returned/logged field.
  const expandedQuery = expandCentralQuery(cleanQuery);

  let queryEmbedding: number[] = [];
  if (options.embedder) {
    const embedded = await options.embedder([expandedQuery]);
    queryEmbedding = Array.isArray(embedded?.[0]) ? embedded[0] : [];
  } else if (options.preferRemote) {
    const embedded = await embedTexts([expandedQuery], { preferRemote: true });
    queryEmbedding = embedded[0] ?? [];
  } else {
    const embedded = await embedTexts([expandedQuery]);
    queryEmbedding = embedded[0] ?? [];
  }

  const { data, error } = await db.rpc("search_central_knowledge", {
    p_query: expandedQuery,
    p_embedding: toPgVectorLiteral(queryEmbedding),
    p_limit: limit,
    p_half_life_days: halfLifeDays,
  });
  if (error) throw new Error(`search_central_knowledge: ${error.message}`);

  const results = (Array.isArray(data) ? data : []).map((row) =>
    normalizePromotedRow((row ?? {}) as Record<string, unknown>),
  );

  if (options.includeEmerging && results.length < limit) {
    try {
      const remaining = limit - results.length;
      const candidates = await fetchEmergingSignals(db, cleanQuery, {
        limit: remaining,
        now,
        halfLifeDays,
      });
      const seenIds = new Set(results.map((result) => result.id).filter(Boolean));
      const seenClusterKeys = new Set(results.map((result) => result.cluster_key).filter(Boolean));
      for (const candidate of candidates) {
        if (results.length >= limit) break;
        if (candidate.id && seenIds.has(candidate.id)) continue;
        if (candidate.cluster_key && seenClusterKeys.has(candidate.cluster_key)) continue;
        if (candidate.id) seenIds.add(candidate.id);
        if (candidate.cluster_key) seenClusterKeys.add(candidate.cluster_key);
        results.push(candidate);
      }
    } catch {
      // Emerging hits are best-effort enrichment; promoted results still stand.
    }
  }

  return results.slice(0, limit);
}
