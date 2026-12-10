/**
 * Central consensus pipeline (Phase 1.2).
 *
 * Reads recent `raw_signals` (last 14 days), runs consensus clustering,
 * upserts promoted chunks into `central_knowledge_chunks` on `cluster_key`,
 * stamps each processed signal with its `cluster_key` / `consensus_tier` /
 * `processed_at`, then prunes expired non-evergreen chunks. Production uses
 * the Supabase-backed store (`supabaseAdmin`, service role); offline tests
 * inject an in-memory store via `options.store`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

import {
  type CentralKnowledgeChunkInsert,
  type ConsensusSignal,
  type RunConsensusClusteringOptions,
  runConsensusClustering,
} from "./consensus";
import { toPgVectorLiteral } from "./embeddings";

export const CENTRAL_CONSENSUS_LOOKBACK_DAYS = 14;
export const CENTRAL_CONSENSUS_SIGNAL_LIMIT = 500;

export type SignalProcessingUpdate = {
  id: string;
  cluster_key: string;
  consensus_tier: string;
  processed_at: string;
};

/**
 * Persistence seam for the pipeline. Production uses the Supabase-backed
 * store below; offline tests inject an in-memory store so no network or
 * database is needed.
 */
export type CentralConsensusStore = {
  listRecentSignals: (options: { since: string; limit: number }) => Promise<ConsensusSignal[]>;
  upsertChunks: (chunks: CentralKnowledgeChunkInsert[]) => Promise<number>;
  markSignalsProcessed: (updates: SignalProcessingUpdate[]) => Promise<number>;
  pruneExpiredChunks: () => Promise<number>;
};

export type RunCentralConsensusPipelineOptions = {
  now?: Date | string;
  store?: CentralConsensusStore;
  /** Supabase client override; ignored when `store` is provided. */
  client?: SupabaseClient;
  lookbackDays?: number;
  limit?: number;
  clusterThreshold?: number;
  prThreshold?: number;
  /** Passed through to the embedder; set true to prefer Gemini when a key exists. */
  preferRemote?: boolean;
  embedder?: RunConsensusClusteringOptions["embedder"];
};

/** Aggregate outcome of one pipeline pass, surfaced by the cron route as JSON. */
export type CentralConsensusPipelineResult = {
  ok: boolean;
  checkedAt: string;
  since: string;
  signals: number;
  clusters: number;
  promoted: number;
  chunksUpserted: number;
  markedProcessed: number;
  pruned: number;
  tiers: Record<string, number>;
};

/** Supabase-backed store used in production (service role via `supabaseAdmin`). */
export function createSupabaseCentralConsensusStore(
  db: SupabaseClient = supabaseAdmin(),
): CentralConsensusStore {
  return {
    async listRecentSignals({ since, limit }) {
      const { data, error } = await db
        .from("raw_signals")
        .select("*")
        .gte("ingested_at", since)
        .order("ingested_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`list recent raw_signals: ${error.message}`);
      return (data ?? []) as ConsensusSignal[];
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
      if (error) throw new Error(`upsert central_knowledge_chunks: ${error.message}`);
      return Array.isArray(data) ? data.length : rows.length;
    },
    async markSignalsProcessed(updates) {
      if (updates.length === 0) return 0;
      // One UPDATE per (cluster_key, consensus_tier, processed_at) group.
      const groups = new Map<string, SignalProcessingUpdate[]>();
      for (const update of updates) {
        const key = `${update.cluster_key}\u0000${update.consensus_tier}\u0000${update.processed_at}`;
        const group = groups.get(key);
        if (group) group.push(update);
        else groups.set(key, [update]);
      }
      let marked = 0;
      for (const group of groups.values()) {
        const first = group[0] as SignalProcessingUpdate;
        const { data, error } = await db
          .from("raw_signals")
          .update({
            cluster_key: first.cluster_key,
            consensus_tier: first.consensus_tier,
            processed_at: first.processed_at,
          })
          .in(
            "id",
            group.map((update) => update.id),
          )
          .select("id");
        if (error) throw new Error(`mark raw_signals processed: ${error.message}`);
        marked += Array.isArray(data) ? data.length : group.length;
      }
      return marked;
    },
    async pruneExpiredChunks() {
      const { data, error } = await db.rpc("prune_expired_central_chunks");
      if (error) throw new Error(`prune_expired_central_chunks: ${error.message}`);
      const count = typeof data === "number" ? data : Number(data);
      return Number.isFinite(count) ? count : 0;
    },
  };
}

/**
 * Run one consensus pass: cluster recent signals, upsert promoted chunks,
 * stamp processed signals, and prune expired chunks.
 */
export async function runCentralConsensusPipeline(
  options: RunCentralConsensusPipelineOptions = {},
): Promise<CentralConsensusPipelineResult> {
  const now =
    options.now instanceof Date ? options.now : options.now ? new Date(options.now) : new Date();
  const lookbackDays = options.lookbackDays ?? CENTRAL_CONSENSUS_LOOKBACK_DAYS;
  const limit = options.limit ?? CENTRAL_CONSENSUS_SIGNAL_LIMIT;
  const since = new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000);
  const store =
    options.store ?? createSupabaseCentralConsensusStore(options.client ?? supabaseAdmin());

  const signals = await store.listRecentSignals({ since: since.toISOString(), limit });

  const { clusters, chunks } = await runConsensusClustering(signals, {
    now,
    ...(options.clusterThreshold !== undefined
      ? { clusterThreshold: options.clusterThreshold }
      : {}),
    ...(options.prThreshold !== undefined ? { prThreshold: options.prThreshold } : {}),
    ...(options.preferRemote !== undefined ? { preferRemote: options.preferRemote } : {}),
    ...(options.embedder ? { embedder: options.embedder } : {}),
  });

  const chunksUpserted = await store.upsertChunks(chunks);

  const processedAt = now.toISOString();
  const updates: SignalProcessingUpdate[] = clusters.flatMap((cluster) =>
    cluster.signals.map((signal) => ({
      id: signal.id,
      cluster_key: cluster.cluster_key,
      consensus_tier: cluster.tier,
      processed_at: processedAt,
    })),
  );
  const markedProcessed = await store.markSignalsProcessed(updates);

  let pruned = 0;
  let pruneFailed = false;
  try {
    pruned = await store.pruneExpiredChunks();
  } catch {
    pruned = 0;
    pruneFailed = true;
  }

  const tiers: Record<string, number> = {};
  for (const cluster of clusters) tiers[cluster.tier] = (tiers[cluster.tier] ?? 0) + 1;

  return {
    ok: !pruneFailed,
    checkedAt: now.toISOString(),
    since: since.toISOString(),
    signals: signals.length,
    clusters: clusters.length,
    promoted: chunks.length,
    chunksUpserted,
    markedProcessed,
    pruned,
    tiers,
  };
}
