import "server-only";

import { createHash } from "node:crypto";

import { itemsTable } from "@/lib/data/read-tables";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { GlobalKnowledgeArtifact } from "./global-knowledge";
import { chunkRailText } from "./knowledge-chunks";

export const RAIL_INDEX_BATCH_LIMIT = 10;

export type RailIndexEvent = {
  id: number;
  workspaceId: string | null;
  eventType: "insert" | "update" | "delete";
  sourceType: string;
  sourceId: string;
  indexerVersion: number;
  attempts?: number;
  payload?: Record<string, unknown>;
};

export type RailIndexSource = {
  id: string;
  workspaceId: string | null;
  title: string;
  content: string;
  url?: string;
  publishedAt?: string;
  metadata: Record<string, unknown>;
};

export type RailIndexDocument = {
  workspaceId: string | null;
  evidenceKind: "product" | "workspace";
  sourceType: string;
  sourceId: string;
  title: string;
  content: string;
  url?: string;
  approved: boolean;
  contentHash: string;
  indexerVersion: number;
  metadata: Record<string, unknown>;
};

export type RailIndexStore = {
  listPending(limit: number): Promise<RailIndexEvent[]>;
  countPending(): Promise<number>;
  loadSource(event: RailIndexEvent): Promise<RailIndexSource | null>;
  upsertKnowledge(input: {
    document: RailIndexDocument;
    chunks: Array<{ index: number; text: string; metadata: { title?: string } }>;
  }): Promise<{ id: string; changed: boolean }>;
  deleteKnowledge(filter: {
    workspaceId: string | null;
    sourceType: string;
    sourceId: string;
    indexerVersion?: number;
  }): Promise<void>;
  markDone(id: number): Promise<void>;
  markFailed(id: number, message: string): Promise<void>;
};

function sourceFromPayload(event: RailIndexEvent): RailIndexSource | null {
  const payload = event.payload ?? {};
  if (typeof payload.title !== "string" || typeof payload.content !== "string") return null;
  return {
    id: event.sourceId,
    workspaceId: event.workspaceId,
    title: payload.title,
    content: payload.content,
    url: typeof payload.url === "string" ? payload.url : undefined,
    publishedAt: typeof payload.publishedAt === "string" ? payload.publishedAt : undefined,
    metadata:
      payload.metadata && typeof payload.metadata === "object"
        ? (payload.metadata as Record<string, unknown>)
        : {},
  };
}

function productionStore(): RailIndexStore {
  const db = supabaseAdmin();
  return {
    async listPending(limit) {
      const { data, error } = await db
        .from("rail_index_outbox")
        .select("*")
        .eq("status", "pending")
        .lte("available_at", new Date().toISOString())
        .order("id", { ascending: true })
        .limit(limit);
      if (error) throw new Error("rail outbox read failed");
      return (data ?? []).map((row) => ({
        id: Number(row.id),
        workspaceId: row.workspace_id ?? null,
        eventType: row.event_type,
        sourceType: row.source_type,
        sourceId: row.source_id,
        indexerVersion: Number(row.indexer_version),
        attempts: Number(row.attempts ?? 0),
        payload: row.payload ?? {},
      }));
    },
    async countPending() {
      const { count, error } = await db
        .from("rail_index_outbox")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (error) throw new Error("rail outbox count failed");
      return count ?? 0;
    },
    async loadSource(event) {
      const payload = sourceFromPayload(event);
      if (payload) return payload;
      if (event.sourceType === "items") {
        let query = db
          .from(itemsTable())
          .select(
            "id, workspace_id, title, keyword, body, author, url, published, source, deleted_at",
          )
          .eq("id", event.sourceId);
        if (event.workspaceId) query = query.eq("workspace_id", event.workspaceId);
        const { data, error } = await query.maybeSingle();
        if (error) throw new Error("rail item read failed");
        if (!data || data.deleted_at != null) return null;
        return {
          id: data.id,
          workspaceId: data.workspace_id ?? event.workspaceId,
          title: data.title || data.keyword || "",
          content: [data.title, data.body, data.author].filter(Boolean).join("\n"),
          url: data.url,
          publishedAt: data.published ?? undefined,
          metadata: { source: data.source, keyword: data.keyword },
        };
      }
      return null;
    },
    async upsertKnowledge({ document, chunks }) {
      let query = db
        .from("rail_knowledge_documents")
        .select("id,content_hash")
        .eq("source_type", document.sourceType)
        .eq("source_key", document.sourceId)
        .eq("indexer_version", document.indexerVersion);
      query = document.workspaceId
        ? query.eq("workspace_id", document.workspaceId)
        : query.is("workspace_id", null);
      const { data: existingRows, error: readError } = await query.maybeSingle();
      if (readError) throw new Error("rail knowledge lookup failed");
      const existing = existingRows as { id?: string; content_hash?: string } | null;
      const changed = !existing || existing.content_hash !== document.contentHash;
      const id = existing?.id ?? crypto.randomUUID();
      const row = {
        id,
        workspace_id: document.workspaceId,
        evidence_kind: document.evidenceKind,
        source_type: document.sourceType,
        source_key: document.sourceId,
        title: document.title,
        url: document.url ?? null,
        content: document.content,
        metadata: document.metadata,
        approved: document.approved,
        content_hash: document.contentHash,
        indexer_version: document.indexerVersion,
      };
      const { error } = await db.from("rail_knowledge_documents").upsert(row, { onConflict: "id" });
      if (error) throw new Error("rail knowledge upsert failed");
      if (changed) {
        const { error: chunkDeleteError } = await db
          .from("rail_knowledge_chunks")
          .delete()
          .eq("document_id", id);
        if (chunkDeleteError) throw new Error("rail chunk delete failed");
        const { error: chunkError } = await db.from("rail_knowledge_chunks").insert(
          chunks.map((chunk) => ({
            document_id: id,
            workspace_id: document.workspaceId,
            chunk_index: chunk.index,
            title: chunk.metadata.title ?? document.title,
            content: chunk.text,
          })),
        );
        if (chunkError) {
          const { error: resetError } = await db
            .from("rail_knowledge_documents")
            .update({ content_hash: null })
            .eq("id", id);
          if (resetError) {
            const { error: purgeError } = await db
              .from("rail_knowledge_documents")
              .delete()
              .eq("id", id);
            if (purgeError) throw new Error("rail knowledge reset failed");
          }
          throw new Error("rail chunk insert failed");
        }
      }
      let older = db
        .from("rail_knowledge_documents")
        .delete()
        .eq("source_type", document.sourceType)
        .eq("source_key", document.sourceId)
        .lt("indexer_version", document.indexerVersion);
      older = document.workspaceId
        ? older.eq("workspace_id", document.workspaceId)
        : older.is("workspace_id", null);
      const { error: olderError } = await older;
      if (olderError) throw new Error("rail older knowledge delete failed");
      return { id, changed };
    },
    async deleteKnowledge(filter) {
      let query = db
        .from("rail_knowledge_documents")
        .delete()
        .eq("source_type", filter.sourceType)
        .eq("source_key", filter.sourceId);
      if (filter.indexerVersion !== undefined) {
        query = query.eq("indexer_version", filter.indexerVersion);
      }
      query = filter.workspaceId
        ? query.eq("workspace_id", filter.workspaceId)
        : query.is("workspace_id", null);
      const { error } = await query;
      if (error) throw new Error("rail knowledge delete failed");
    },
    async markDone(id) {
      const { error } = await db
        .from("rail_index_outbox")
        .update({ status: "done", processed_at: new Date().toISOString(), last_error: null })
        .eq("id", id);
      if (error) throw new Error("rail outbox mark done failed");
    },
    async markFailed(id, message) {
      const { data, error: readError } = await db
        .from("rail_index_outbox")
        .select("attempts")
        .eq("id", id)
        .maybeSingle();
      if (readError) throw new Error("rail outbox read failed");
      const attempts = Number((data as { attempts?: number } | null)?.attempts ?? 0) + 1;
      const { error } = await db
        .from("rail_index_outbox")
        .update({
          status: attempts >= 3 ? "failed" : "pending",
          attempts,
          available_at:
            attempts >= 3
              ? new Date().toISOString()
              : new Date(Date.now() + attempts * 30_000).toISOString(),
          last_error: message.slice(0, 500),
        })
        .eq("id", id);
      if (error) throw new Error("rail outbox mark failed");
    },
  };
}

export function createRailIndexWorker(store: RailIndexStore) {
  return {
    async process(limit = RAIL_INDEX_BATCH_LIMIT) {
      const bounded = Math.max(1, Math.min(RAIL_INDEX_BATCH_LIMIT, Math.trunc(limit)));
      const events = await store.listPending(bounded);
      let processed = 0;
      let failed = 0;
      for (const event of events) {
        try {
          if (event.eventType === "delete") {
            await store.deleteKnowledge({
              workspaceId: event.workspaceId,
              sourceType: event.sourceType,
              sourceId: event.sourceId,
              indexerVersion: event.indexerVersion,
            });
          } else {
            const source = await store.loadSource(event);
            if (!source) throw new Error("source missing");
            const chunks = chunkRailText({ text: source.content, title: source.title });
            const contentHash = createHash("sha256")
              .update(`${event.indexerVersion}|${source.title}|${source.content}`)
              .digest("hex");
            await store.upsertKnowledge({
              document: {
                workspaceId: event.workspaceId,
                evidenceKind: "workspace",
                sourceType: event.sourceType,
                sourceId: event.sourceId,
                title: source.title,
                content: source.content,
                url: source.url,
                approved: false,
                contentHash,
                indexerVersion: event.indexerVersion,
                metadata: source.metadata,
              },
              chunks,
            });
          }
          await store.markDone(event.id);
          processed += 1;
        } catch (error) {
          await store.markFailed(event.id, error instanceof Error ? error.message : "index failed");
          failed += 1;
        }
      }
      return { processed, failed, remaining: await store.countPending() };
    },
  };
}

export async function processRailIndexBatch(limit = RAIL_INDEX_BATCH_LIMIT) {
  return createRailIndexWorker(productionStore()).process(limit);
}

export async function indexGlobalKnowledgeArtifacts(
  artifacts: GlobalKnowledgeArtifact[],
  store: RailIndexStore = productionStore(),
): Promise<number> {
  let indexed = 0;
  for (const artifact of artifacts) {
    const chunks = chunkRailText({ text: artifact.content, title: artifact.title });
    await store.upsertKnowledge({
      document: {
        workspaceId: null,
        evidenceKind: "product",
        sourceType: "product",
        sourceId: artifact.sourceId,
        title: artifact.title,
        content: artifact.content,
        url: artifact.url,
        approved: artifact.approved,
        contentHash: artifact.contentHash,
        indexerVersion: artifact.indexerVersion,
        metadata: artifact.metadata,
      },
      chunks,
    });
    indexed += 1;
  }
  return indexed;
}

export async function enqueueRailIndex(event: {
  workspaceId: string | null;
  eventType: "insert" | "update" | "delete";
  sourceType: string;
  sourceId: string;
  payload?: Record<string, unknown>;
  indexerVersion?: number;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("rail_index_outbox")
    .insert({
      workspace_id: event.workspaceId,
      event_type: event.eventType,
      source_type: event.sourceType,
      source_id: event.sourceId,
      payload: event.payload ?? {},
      indexer_version: event.indexerVersion ?? 1,
    });
  if (error) throw new Error("rail index enqueue failed");
}

export async function enqueueRailIndexSafely(event: {
  workspaceId: string | null;
  eventType: "insert" | "update" | "delete";
  sourceType: string;
  sourceId: string;
  payload?: Record<string, unknown>;
  indexerVersion?: number;
}): Promise<boolean> {
  try {
    await enqueueRailIndex(event);
    return true;
  } catch {
    console.error(
      JSON.stringify({
        event: "rail_index_enqueue_failed",
        source_type: event.sourceType,
        source_id: event.sourceId,
      }),
    );
    return false;
  }
}
