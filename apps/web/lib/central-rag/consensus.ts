/**
 * Consensus clustering engine (Phase 1.2).
 *
 * Groups recent `raw_signals` covering the same topic with anchor-verified
 * clustering (a signal joins a cluster only when directly compatible with
 * the cluster anchor, so unrelated articles never chain together; in local
 * embedding mode also a shared title-entity fallback for Thai copy the
 * hashed local embedder scores low), after stripping WordPress RSS tails,
 * collapses near-duplicate press-release copies — including syndicated Thai
 * headlines with normalized-title trigram Jaccard >= 0.85 — into ONE vote
 * (a shared `syndicationKey` PR Cluster), and classifies each
 * cluster with `classifyClaimEvidence` from `@/lib/rail/market-consensus`:
 * every signal becomes support evidence keyed by `source_domain`, Tier 1
 * sources count as authoritative. Only `corroborated` (>= 2 independent
 * groups + independent Tier 1 authority) and `high_consensus` (>= 3) are
 * promoted into `central_knowledge_chunks` records (45-day TTL, distilled
 * summary, clickable sources, averaged L2-normalized cluster embedding);
 * `emerging` and `unconfirmed` clusters never produce a chunk.
 */

import { createHash } from "node:crypto";

import { isOffTopicNoiseSignal } from "@/lib/central-ingest/hygiene";
import type { Lane } from "@/lib/central-ingest/types";
import {
  classifyClaimEvidence,
  type MarketClaimEvidence,
  type MarketClaimEvidenceDecision,
  type MarketClaimEvidenceTier,
} from "@/lib/rail/market-consensus";

import { cosineSimilarity, EMBEDDING_DIM, embedTexts } from "./embeddings";

export type CentralChunkLane = Lane | "digest" | "crowd";
export type CentralChunkConfidenceTier = "corroborated" | "high_consensus" | "evergreen";

/** One `raw_signals` row as read by the consensus pipeline. */
export type ConsensusSignal = {
  id: string;
  source_key?: string;
  source_domain: string;
  source_tier: number;
  lane: Lane;
  canonical_url?: string;
  url?: string;
  title: string;
  summary?: string;
  content_hash?: string | null;
  published_at?: string | null;
  ingested_at?: string | null;
};

export type CentralChunkSource = {
  title: string;
  url: string;
  source_domain: string;
  source_tier: number;
  published_at: string | null;
};

/** Row shape accepted by the `central_knowledge_chunks` upsert (embedding as vector values). */
export type CentralKnowledgeChunkInsert = {
  cluster_key: string;
  title: string;
  summary: string;
  lane: CentralChunkLane;
  confidence_tier: CentralChunkConfidenceTier;
  source_count: number;
  raw_signal_count: number;
  pr_collapsed_count: number;
  has_tier1_authority: boolean;
  is_evergreen: boolean;
  sources: CentralChunkSource[];
  evidence_ids: string[];
  embedding: number[];
  published_at: string;
  expires_at: string | null;
  updated_at: string;
};

export type ConsensusCluster = {
  cluster_key: string;
  tier: MarketClaimEvidenceTier;
  decision: MarketClaimEvidenceDecision;
  signals: ConsensusSignal[];
  signalIds: string[];
  /** Shared PR syndication key per signal id (only multi-copy PR groups). */
  syndicationBySignalId: Record<string, string>;
  prCollapsedCount: number;
  embedding: number[];
  chunk: CentralKnowledgeChunkInsert | null;
};

export type ConsensusClusteringResult = {
  clusters: ConsensusCluster[];
  chunks: CentralKnowledgeChunkInsert[];
};

export type RunConsensusClusteringOptions = {
  /** Same-topic threshold; default 0.78. PR pairs (> prThreshold) always cluster. */
  clusterThreshold?: number;
  /** Near-duplicate PR threshold; default 0.92. */
  prThreshold?: number;
  /** Chunk TTL in days for promoted chunks; default 45. */
  chunkTtlDays?: number;
  now?: Date | string;
  /** Injectable embedder (offline tests); defaults to `embedTexts`. */
  embedder?: (texts: string[]) => Promise<number[][]> | number[][];
  /** Passed to `embedTexts` when no `embedder` is injected; default false (local). */
  preferRemote?: boolean;
};

export const DEFAULT_CLUSTER_THRESHOLD = 0.78;
export const DEFAULT_PR_THRESHOLD = 0.92;
export const CHUNK_TTL_DAYS = 45;
/** Local-embedding entity fallback: at least this many shared salient entities... */
export const LOCAL_ENTITY_CLUSTER_MIN_SHARED = 2;
/** ...plus a cosine floor, so unrelated texts merely naming the same brand stay apart. */
export const LOCAL_ENTITY_CLUSTER_MIN_COSINE = 0.14;
/** Thai headline trigram Jaccard at/above which copies collapse to one PR vote. */
export const THAI_TITLE_TRIGRAM_JACCARD_THRESHOLD = 0.85;

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Remove WordPress RSS boilerplate tails (`The post ... appeared first on
 * ...`, `Continue reading ...`) so feed chrome never reaches embedding,
 * entity extraction, or distilled chunk summaries.
 */
export function stripRssBoilerplate(text: string): string {
  if (typeof text !== "string") return "";
  const tails = [
    /\bThe post\b[\s\S]*?\bappeared first on\b[\s\S]*$/i,
    /\bContinue reading\b[\s\S]*$/i,
  ];
  let cut = text.length;
  for (const tail of tails) {
    const match = tail.exec(text);
    if (match && match.index < cut) cut = match.index;
  }
  return text.slice(0, cut).trim();
}

/**
 * Generic corpus words that name the market, the calendar, or a publisher —
 * never a topic. Title entities in this set do not count as shared-topic
 * evidence when clustering.
 */
export const GENERIC_STOP_ENTITIES: ReadonlySet<string> = new Set([
  "bangkok",
  "thailand",
  "thai",
  "2025",
  "2026",
  "2027",
  "top",
  "new",
  "ceo",
  "news",
  "report",
  "post",
  "first",
  "appeared",
  "thestandard",
  "brandbuffet",
  "brandinside",
  "techsauce",
  "thumbsup",
  "marketingoops",
  "producthunt",
  "hackernews",
  "pantip",
  "google",
  "world",
  "market",
  "global",
  "digital",
  "brand",
  "value",
  "update",
]);

function signalTier(value: unknown): number {
  const tier = typeof value === "number" ? value : Number(value);
  return tier === 1 || tier === 2 || tier === 3 ? tier : 3;
}

function publishedTime(signal: ConsensusSignal): number {
  const parsed = signal.published_at ? Date.parse(signal.published_at) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/** Priority for picking a cluster representative: Tier 1 first, then newest, then id. */
function compareByPriority(a: ConsensusSignal, b: ConsensusSignal): number {
  if (a.source_tier !== b.source_tier) return a.source_tier - b.source_tier;
  const timeA = publishedTime(a);
  const timeB = publishedTime(b);
  if (timeA !== timeB) return timeB - timeA;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "cluster";
}

/** Stable cluster key from the representative title, so re-runs upsert the same chunk. */
export function deriveClusterKey(title: string): string {
  const normalized = cleanString(title) || "cluster";
  const hash = createHash("sha256").update(normalized.toLowerCase()).digest("hex").slice(0, 8);
  return `${slugifyTitle(normalized)}-${hash}`;
}

/** Common English stop words plus calendar words, never salient brand entities. */
const SALIENT_ENTITY_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "these",
  "those",
  "are",
  "was",
  "were",
  "been",
  "being",
  "has",
  "have",
  "had",
  "will",
  "would",
  "can",
  "could",
  "should",
  "may",
  "might",
  "its",
  "it",
  "in",
  "into",
  "on",
  "at",
  "to",
  "of",
  "by",
  "as",
  "or",
  "an",
  "a",
  "over",
  "under",
  "after",
  "before",
  "during",
  "about",
  "against",
  "between",
  "through",
  "per",
  "via",
  "amid",
  "says",
  "said",
  "told",
  "according",
  // Generic geography/demonyms of the Thai media corpus: naming the country
  // says nothing about which topic a signal covers, so they never count.
  "thai",
  "thailand",
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

function containsThaiScript(value: string): boolean {
  return /[\u0E00-\u0E7F]/u.test(value);
}

function containsLatinLetters(value: string): boolean {
  return /[A-Za-z]/.test(value);
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

type SalientToken = {
  raw: string;
  lower: string;
  sentenceInitial: boolean;
};

function hasUppercaseLetter(value: string): boolean {
  return /\p{Lu}/u.test(value);
}

/** CamelCase / acronym / alphanumeric brand shapes such as `ChatGPT`, `TEN`, `GPT4`. */
function isBrandLikeToken(raw: string): boolean {
  return (
    /[a-z][A-Z]/.test(raw) ||
    (/^[A-Z0-9]+$/.test(raw) && /[A-Z]/.test(raw)) ||
    (/[A-Za-z]/.test(raw) && /\d/.test(raw))
  );
}

/**
 * Salient entities of a text, lower-cased and de-duplicated in first-seen order:
 * brand / proper Latin tokens (length >= 3, common stop words excluded), plus
 * Latin tokens sitting next to Thai script (Thai copy often leaves brand names
 * lower-case) and the resulting Thai-adjacent brand phrases (for example a
 * Latin brand token immediately followed by a Thai word).
 */
export function extractSalientEntities(text: string): string[] {
  if (typeof text !== "string" || !text.trim()) return [];

  const tokens: SalientToken[] = [];
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const raw = match[0];
    const index = match.index ?? 0;
    const before = text.slice(0, index).trimEnd();
    tokens.push({
      raw,
      lower: raw.toLowerCase(),
      sentenceInitial: before === "" || /[.!?\n]$/.test(before),
    });
  }

  // A capitalized word only counts as proper when it also appears capitalized
  // mid-sentence somewhere (or is brand-shaped); sentence-initial capitalization
  // alone ("Thai brands shift...") is ordinary English orthography.
  const properNonInitial = new Set<string>();
  for (const token of tokens) {
    if (
      !token.sentenceInitial &&
      hasUppercaseLetter(token.raw) &&
      codePointLength(token.raw) >= 3 &&
      !SALIENT_ENTITY_STOP_WORDS.has(token.lower)
    ) {
      properNonInitial.add(token.lower);
    }
  }

  const entities = new Set<string>();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] as SalientToken;
    if (codePointLength(token.raw) < 3) continue;
    if (SALIENT_ENTITY_STOP_WORDS.has(token.lower)) continue;
    if (!containsLatinLetters(token.raw)) continue;

    const previous = tokens[index - 1];
    const next = tokens[index + 1];
    const adjacentThai =
      previous && containsThaiScript(previous.raw)
        ? previous
        : next && containsThaiScript(next.raw)
          ? next
          : undefined;
    const thaiAdjacent = adjacentThai !== undefined && codePointLength(adjacentThai.raw) >= 3;

    const brandLike = isBrandLikeToken(token.raw);
    const proper =
      hasUppercaseLetter(token.raw) &&
      (!token.sentenceInitial || properNonInitial.has(token.lower) || brandLike);
    if (!proper && !brandLike && !thaiAdjacent) continue;

    entities.add(token.lower);
    if (thaiAdjacent && adjacentThai) {
      const thaiToken = adjacentThai.raw.toLowerCase();
      entities.add(
        adjacentThai === previous ? `${thaiToken} ${token.lower}` : `${token.lower} ${thaiToken}`,
      );
    }
  }
  return [...entities];
}

/**
 * Salient entities of a headline only, with generic stop-entities removed.
 * RSS boilerplate is stripped first. Consecutive Latin brand/proper tokens
 * also yield a two-word phrase entity (for example `ten bangkok`), so a
 * named venue or product stays identifiable even when one word of the name
 * is a generic stop-entity on its own. Summary text never contributes:
 * body copy mentioning a brand in passing is not same-topic evidence.
 */
export function extractTitleEntities(title: string): string[] {
  const clean = stripRssBoilerplate(typeof title === "string" ? title : "");
  if (!clean) return [];
  const raw = extractSalientEntities(clean);
  const rawSet = new Set(raw);
  const entities = new Set(raw.filter((entity) => !GENERIC_STOP_ENTITIES.has(entity)));

  const tokens = [...clean.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((match) => match[0].toLowerCase());
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    const first = tokens[index] as string;
    const second = tokens[index + 1] as string;
    if (codePointLength(first) < 3 || codePointLength(second) < 3) continue;
    if (!containsLatinLetters(first) || !containsLatinLetters(second)) continue;
    if (SALIENT_ENTITY_STOP_WORDS.has(first) || SALIENT_ENTITY_STOP_WORDS.has(second)) continue;
    if (GENERIC_STOP_ENTITIES.has(first) && GENERIC_STOP_ENTITIES.has(second)) continue;
    if (!rawSet.has(first) && !rawSet.has(second)) continue;
    entities.add(`${first} ${second}`);
  }
  return [...entities];
}

/** Title with case, punctuation, and spacing removed, for trigram comparison. */
export function normalizeTitleForTrigrams(title: string): string {
  return cleanString(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

/** Character 3-grams (by code point) of the normalized title. */
export function normalizedTitleTrigrams(title: string): Set<string> {
  const normalized = normalizeTitleForTrigrams(title);
  const chars = Array.from(normalized);
  const trigrams = new Set<string>();
  if (chars.length < 3) {
    if (normalized) trigrams.add(normalized);
    return trigrams;
  }
  for (let index = 0; index + 3 <= chars.length; index += 1) {
    trigrams.add(chars.slice(index, index + 3).join(""));
  }
  return trigrams;
}

/** Jaccard similarity of two titles' normalized character-trigram sets. */
export function titleTrigramJaccard(a: string, b: string): number {
  return trigramSetJaccard(normalizedTitleTrigrams(a), normalizedTitleTrigrams(b));
}

function trigramSetJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const trigram of a) {
    if (b.has(trigram)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function countSharedEntities(a: Set<string>, b: Set<string>): number {
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const entity of smaller) {
    if (larger.has(entity)) shared += 1;
  }
  return shared;
}

function normalizeSignal(raw: ConsensusSignal, index: number): ConsensusSignal | null {
  const record = (raw ?? {}) as ConsensusSignal;
  const id = cleanString(record.id) || `signal-${index}`;
  const sourceDomain = cleanString(record.source_domain).toLowerCase();
  if (!sourceDomain) return null;
  return {
    id,
    source_key: cleanString(record.source_key) || undefined,
    source_domain: sourceDomain,
    source_tier: signalTier(record.source_tier),
    lane: record.lane,
    canonical_url: cleanString(record.canonical_url) || undefined,
    url: cleanString(record.url) || undefined,
    title: stripRssBoilerplate(cleanString(record.title)),
    summary: stripRssBoilerplate(cleanString(record.summary)),
    content_hash: cleanString(record.content_hash) || null,
    published_at: cleanString(record.published_at) || null,
    ingested_at: cleanString(record.ingested_at) || null,
  };
}

function signalText(signal: ConsensusSignal): string {
  return `${signal.title} ${signal.title} ${signal.summary ?? ""}`.trim();
}

function signalUrl(signal: ConsensusSignal): string {
  return signal.canonical_url || signal.url || "";
}

/**
 * Anchor-verified grouping: indices are visited in priority order and a
 * candidate may only join a group whose anchor (its first, highest-priority
 * member) it is directly compatible with. Groups are never merged, so a
 * signal that merely bridges two topics (A~B and B~C while A≁C) cannot
 * chain unrelated articles into one cluster. `scoreWithAnchor` returns
 * null for "not directly compatible"; higher scores win when several
 * anchors are compatible.
 */
function anchorVerifiedGroups(
  order: readonly number[],
  scoreWithAnchor: (anchor: number, candidate: number) => number | null,
): number[][] {
  const anchors: number[] = [];
  const groups: number[][] = [];
  for (const index of order) {
    let bestGroup = -1;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (let groupIndex = 0; groupIndex < anchors.length; groupIndex += 1) {
      const score = scoreWithAnchor(anchors[groupIndex] as number, index);
      if (score !== null && score > bestScore) {
        bestScore = score;
        bestGroup = groupIndex;
      }
    }
    if (bestGroup >= 0) {
      (groups[bestGroup] as number[]).push(index);
    } else {
      anchors.push(index);
      groups.push([index]);
    }
  }
  return groups;
}

function averageNormalizedEmbedding(vectors: number[][]): number[] {
  const mean = new Array<number>(EMBEDDING_DIM).fill(0);
  for (const vector of vectors) {
    for (let index = 0; index < EMBEDDING_DIM; index += 1) {
      mean[index] = (mean[index] ?? 0) + (vector[index] ?? 0);
    }
  }
  let norm = 0;
  for (const value of mean) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm === 0 || !Number.isFinite(norm)) return mean;
  return mean.map((value) => value / norm);
}

function distillSummary(signalsByPriority: ConsensusSignal[], fallbackTitle: string): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const signal of signalsByPriority) {
    const candidate = cleanString(signal.summary) || cleanString(signal.title);
    const key = candidate.toLowerCase();
    if (candidate && !seen.has(key)) {
      seen.add(key);
      parts.push(candidate);
    }
    if (parts.length >= 2) break;
  }
  const summary = (parts.join(" ") || fallbackTitle).replace(/\s+/g, " ").trim();
  return summary.length > 600 ? summary.slice(0, 600).trim() : summary;
}

function dominantLane(signalsByPriority: ConsensusSignal[]): CentralChunkLane {
  const counts = new Map<string, number>();
  for (const signal of signalsByPriority) {
    const lane = cleanString(signal.lane) || "media";
    counts.set(lane, (counts.get(lane) ?? 0) + 1);
  }
  let bestLane = cleanString(signalsByPriority[0]?.lane) || "media";
  let bestCount = -1;
  for (const signal of signalsByPriority) {
    const lane = cleanString(signal.lane) || "media";
    const count = counts.get(lane) ?? 0;
    if (count > bestCount) {
      bestCount = count;
      bestLane = lane;
    }
  }
  return bestLane as CentralChunkLane;
}

function buildChunk(args: {
  clusterKey: string;
  tier: "corroborated" | "high_consensus";
  decision: MarketClaimEvidenceDecision;
  signals: ConsensusSignal[];
  prCollapsedCount: number;
  embedding: number[];
  now: Date;
  ttlDays: number;
}): CentralKnowledgeChunkInsert {
  const byPriority = [...args.signals].sort(compareByPriority);
  const representative = byPriority[0] as ConsensusSignal;
  const title =
    cleanString(representative.title) ||
    cleanString(representative.summary).slice(0, 120) ||
    args.clusterKey;
  const summary = distillSummary(byPriority, title);
  const expiresAt = new Date(args.now.getTime() + args.ttlDays * 24 * 60 * 60 * 1000);

  const sources: CentralChunkSource[] = [];
  const seenUrls = new Set<string>();
  for (const signal of byPriority) {
    const url = signalUrl(signal);
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    sources.push({
      title: signal.title || title,
      url,
      source_domain: signal.source_domain,
      source_tier: signal.source_tier,
      published_at: signal.published_at ?? null,
    });
  }

  const latestPublished = [...args.signals].sort((a, b) => publishedTime(b) - publishedTime(a))[0];
  const publishedAt =
    latestPublished && Number.isFinite(publishedTime(latestPublished))
      ? new Date(publishedTime(latestPublished)).toISOString()
      : args.now.toISOString();

  return {
    cluster_key: args.clusterKey,
    title,
    summary,
    lane: dominantLane(byPriority),
    confidence_tier: args.tier,
    source_count: args.decision.independentSupportingGroups,
    raw_signal_count: args.signals.length,
    pr_collapsed_count: args.prCollapsedCount,
    has_tier1_authority: args.decision.hasIndependentAuthority,
    is_evergreen: false,
    sources,
    evidence_ids: [...args.decision.evidenceIds],
    embedding: args.embedding,
    published_at: publishedAt,
    expires_at: expiresAt.toISOString(),
    updated_at: args.now.toISOString(),
  };
}

/**
 * Cluster signals by topic, collapse PR copies to a single vote, classify
 * each cluster, and build chunk records for promoted (corroborated /
 * high_consensus) clusters only.
 */
export async function runConsensusClustering(
  signals: readonly ConsensusSignal[],
  options: RunConsensusClusteringOptions = {},
): Promise<ConsensusClusteringResult> {
  const clusterThreshold = options.clusterThreshold ?? DEFAULT_CLUSTER_THRESHOLD;
  const prThreshold = options.prThreshold ?? DEFAULT_PR_THRESHOLD;
  const ttlDays = options.chunkTtlDays ?? CHUNK_TTL_DAYS;
  const now =
    options.now instanceof Date ? options.now : options.now ? new Date(options.now) : new Date();

  const usable = (Array.isArray(signals) ? signals : [])
    .filter(
      (signal) =>
        !isOffTopicNoiseSignal({
          title: signal?.title ?? "",
          summary: signal?.summary,
          lane: signal?.lane,
          sourceKey: signal?.source_key,
        }),
    )
    .map((signal, index) => normalizeSignal(signal, index))
    .filter((signal): signal is ConsensusSignal => signal !== null);
  if (usable.length === 0) return { clusters: [], chunks: [] };

  const texts = usable.map(signalText);
  const embedder =
    options.embedder ??
    ((items: string[]) => embedTexts(items, { preferRemote: options.preferRemote ?? false }));
  const embedded = await embedder(texts);
  const embeddings = usable.map((_, index) => {
    const vector = Array.isArray(embedded[index]) ? embedded[index] : [];
    const sized = Array.from({ length: EMBEDDING_DIM }, (_, dim) => {
      const value = vector[dim] ?? 0;
      return typeof value === "number" && Number.isFinite(value) ? value : 0;
    });
    let norm = 0;
    for (const value of sized) norm += value * value;
    norm = Math.sqrt(norm);
    return norm > 0 && Number.isFinite(norm) ? sized.map((value) => value / norm) : sized;
  });

  // Local embedding mode: no remote embedder is in play. An injected embedder
  // is what actually runs (offline tests inject the local one), so it counts
  // as local; with the default embedder, `preferRemote: true` means remote.
  const useLocalEntityClustering = Boolean(options.embedder) || !options.preferRemote;
  // Title entities only (RSS boilerplate stripped, generic stop-entities
  // removed): a brand named in passing in body copy is not topic evidence,
  // and boilerplate tails must not manufacture shared entities either.
  const entitySets = usable.map((signal) => new Set(extractTitleEntities(signal.title)));
  const normalizedTitles = usable.map((signal) => normalizeTitleForTrigrams(signal.title));
  const titleTrigramSets = usable.map((signal) => normalizedTitleTrigrams(signal.title));

  // Pairwise similarities (vectors are L2-normalized, so dot == cosine).
  const size = usable.length;
  const similarity = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const isPrPair = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  for (let i = 0; i < size; i += 1) {
    similarity[i]![i] = 1;
    for (let j = i + 1; j < size; j += 1) {
      const cos = cosineSimilarity(embeddings[i]!, embeddings[j]!);
      const sameHash = Boolean(
        usable[i]!.content_hash && usable[i]!.content_hash === usable[j]!.content_hash,
      );
      const exactDuplicateHeadline =
        normalizedTitles[i] !== "" && normalizedTitles[i] === normalizedTitles[j];
      const thaiDuplicateHeadline =
        containsThaiScript(usable[i]!.title) &&
        containsThaiScript(usable[j]!.title) &&
        trigramSetJaccard(titleTrigramSets[i]!, titleTrigramSets[j]!) >=
          THAI_TITLE_TRIGRAM_JACCARD_THRESHOLD;
      const pr = sameHash || cos > prThreshold || exactDuplicateHeadline || thaiDuplicateHeadline;
      similarity[i]![j] = cos;
      similarity[j]![i] = cos;
      isPrPair[i]![j] = pr;
      isPrPair[j]![i] = pr;
    }
  }

  // Anchor-verified grouping in input order (the pipeline reads newest
  // first): a candidate joins a group only when directly compatible with
  // the group's anchor — its first member. Unlike transitive union-find
  // chaining, a bridge signal that resembles two unrelated anchors cannot
  // merge their clusters.
  const visitOrder = usable.map((_, index) => index);

  // PR collapse: near-duplicates (cosine > 0.92, identical content_hash,
  // identical headlines, or syndicated Thai headlines whose normalized title
  // trigram Jaccard >= 0.85) share one syndicationKey, so copies across
  // domains count as a single vote.
  const prGroups = anchorVerifiedGroups(visitOrder, (anchor, candidate) =>
    isPrPair[anchor]![candidate] ? 1 : null,
  );
  const syndicationBySignalId: Record<string, string> = {};
  for (const group of prGroups) {
    if (group.length < 2) continue;
    const representativeId = group.map((index) => usable[index]!.id).sort(compareIds)[0] as string;
    const syndicationKey = `pr-${representativeId}`;
    for (const index of group) syndicationBySignalId[usable[index]!.id] = syndicationKey;
  }

  // Topic clustering against the anchor only: PR pairs and cosine >=
  // clusterThreshold always qualify. In local embedding mode, a candidate
  // from a different source_domain also qualifies when it shares >= 2
  // title entities with the anchor and cosine >= 0.14 — the hashed local
  // embedder scores paraphrased Thai copy low, but shared brand/proper
  // title entities (OpenAI + ChatGPT, the TEN Bangkok phrase) are strong
  // same-topic evidence.
  const topicGroups = anchorVerifiedGroups(visitOrder, (anchor, candidate) => {
    const cos = similarity[anchor]![candidate]!;
    if (isPrPair[anchor]![candidate]) return 2 + cos;
    if (cos >= clusterThreshold) return cos;
    if (
      useLocalEntityClustering &&
      usable[anchor]!.source_domain !== usable[candidate]!.source_domain &&
      cos >= LOCAL_ENTITY_CLUSTER_MIN_COSINE
    ) {
      const shared = countSharedEntities(entitySets[anchor]!, entitySets[candidate]!);
      if (shared >= LOCAL_ENTITY_CLUSTER_MIN_SHARED) return cos + shared * 0.01;
    }
    return null;
  });

  // Per-cluster PR collapsed counts.
  const prGroupsBySignal = new Map<string, number>();
  for (const group of prGroups) {
    if (group.length < 2) continue;
    for (const index of group) prGroupsBySignal.set(usable[index]!.id, group.length);
  }

  const clusters: ConsensusCluster[] = [];
  for (const group of topicGroups) {
    const clusterSignals = group
      .map((index) => usable[index] as ConsensusSignal)
      .sort((a, b) => compareIds(a.id, b.id));

    const evidence: MarketClaimEvidence[] = clusterSignals.map((signal) => ({
      id: signal.id,
      publisherKey: signal.source_domain,
      authoritative: signal.source_tier === 1,
      stance: "support",
      ...(syndicationBySignalId[signal.id]
        ? { syndicationKey: syndicationBySignalId[signal.id] }
        : {}),
      ...(signal.content_hash ? { contentFingerprint: signal.content_hash } : {}),
    }));
    const decision = classifyClaimEvidence(evidence);

    let prCollapsedCount = 0;
    const countedSyncKeys = new Set<string>();
    for (const signal of clusterSignals) {
      const syncKey = syndicationBySignalId[signal.id];
      if (syncKey && !countedSyncKeys.has(syncKey)) {
        countedSyncKeys.add(syncKey);
        prCollapsedCount += (prGroupsBySignal.get(signal.id) ?? 1) - 1;
      }
    }

    const embedding = averageNormalizedEmbedding(group.map((index) => embeddings[index]!));
    const representative = [...clusterSignals].sort(compareByPriority)[0] as ConsensusSignal;
    const clusterKey = deriveClusterKey(
      cleanString(representative.title) ||
        cleanString(representative.summary) ||
        clusterSignals[0]!.id,
    );

    const promotedTier =
      decision.tier === "corroborated" || decision.tier === "high_consensus" ? decision.tier : null;
    const chunk = promotedTier
      ? buildChunk({
          clusterKey,
          tier: promotedTier,
          decision,
          signals: clusterSignals,
          prCollapsedCount,
          embedding,
          now,
          ttlDays,
        })
      : null;

    const clusterSyndication: Record<string, string> = {};
    for (const signal of clusterSignals) {
      const syncKey = syndicationBySignalId[signal.id];
      if (syncKey) clusterSyndication[signal.id] = syncKey;
    }

    clusters.push({
      cluster_key: clusterKey,
      tier: decision.tier,
      decision,
      signals: clusterSignals,
      signalIds: clusterSignals.map((signal) => signal.id),
      syndicationBySignalId: clusterSyndication,
      prCollapsedCount,
      embedding,
      chunk,
    });
  }

  clusters.sort((a, b) => compareIds(a.cluster_key, b.cluster_key));
  return {
    clusters,
    chunks: clusters.flatMap((cluster) => (cluster.chunk ? [cluster.chunk] : [])),
  };
}
