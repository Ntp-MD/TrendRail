/**
 * Consensus clustering engine (Phase 1.2).
 *
 * Groups recent `raw_signals` covering the same topic (cosine similarity
 * against their embeddings), collapses near-duplicate press-release copies
 * into ONE vote (a shared `syndicationKey` PR Cluster), and classifies each
 * cluster with `classifyClaimEvidence` from `@/lib/rail/market-consensus`:
 * every signal becomes support evidence keyed by `source_domain`, Tier 1
 * sources count as authoritative. Only `corroborated` (>= 2 independent
 * groups + independent Tier 1 authority) and `high_consensus` (>= 3) are
 * promoted into `central_knowledge_chunks` records (45-day TTL, distilled
 * summary, clickable sources, averaged L2-normalized cluster embedding);
 * `emerging` and `unconfirmed` clusters never produce a chunk.
 */

import { createHash } from "node:crypto";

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

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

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
    title: cleanString(record.title),
    summary: cleanString(record.summary),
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

class UnionFind {
  private readonly parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, index) => index);
  }

  find(index: number): number {
    let root = index;
    while ((this.parent[root] ?? root) !== root) root = this.parent[root] ?? root;
    let current = index;
    while ((this.parent[current] ?? current) !== root) {
      const next = this.parent[current] ?? current;
      this.parent[current] = root;
      current = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) this.parent[rootB] = rootA;
  }
}

function groupIndicesByRoot(unionFind: UnionFind, size: number): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  for (let index = 0; index < size; index += 1) {
    const root = unionFind.find(index);
    const group = groups.get(root);
    if (group) group.push(index);
    else groups.set(root, [index]);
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
      const pr = sameHash || cos > prThreshold;
      similarity[i]![j] = cos;
      similarity[j]![i] = cos;
      isPrPair[i]![j] = pr;
      isPrPair[j]![i] = pr;
    }
  }

  // PR collapse: near-duplicates (cosine > 0.92 or identical content_hash)
  // share one syndicationKey, so copies across domains count as a single vote.
  const prUnion = new UnionFind(size);
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      if (isPrPair[i]![j]) prUnion.union(i, j);
    }
  }
  const syndicationBySignalId: Record<string, string> = {};
  for (const group of groupIndicesByRoot(prUnion, size).values()) {
    if (group.length < 2) continue;
    const representativeId = group.map((index) => usable[index]!.id).sort(compareIds)[0] as string;
    const syndicationKey = `pr-${representativeId}`;
    for (const index of group) syndicationBySignalId[usable[index]!.id] = syndicationKey;
  }

  // Topic clustering: cosine >= clusterThreshold, plus PR pairs.
  const topicUnion = new UnionFind(size);
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      if (isPrPair[i]![j] || similarity[i]![j]! >= clusterThreshold) topicUnion.union(i, j);
    }
  }
  const topicGroups = groupIndicesByRoot(topicUnion, size);

  // Per-cluster PR collapsed counts.
  const prGroupsBySignal = new Map<string, number>();
  for (const group of groupIndicesByRoot(prUnion, size).values()) {
    if (group.length < 2) continue;
    for (const index of group) prGroupsBySignal.set(usable[index]!.id, group.length);
  }

  const clusters: ConsensusCluster[] = [];
  for (const group of topicGroups.values()) {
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
