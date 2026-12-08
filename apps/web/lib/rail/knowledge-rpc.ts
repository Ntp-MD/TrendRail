import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import type { RailEvidence, RailEvidenceKind } from "./knowledge-types";

type KnowledgeRow = {
  evidence_id?: unknown;
  source_type?: unknown;
  source_id?: unknown;
  title?: unknown;
  url?: unknown;
  content?: unknown;
  published_at?: unknown;
  checked_at?: unknown;
  workspace_id?: unknown;
  metadata?: unknown;
};

type RpcResult =
  | { ok: true; evidence: RailEvidence[] }
  | { ok: false; code: "unauthorized" | "unavailable" | "invalid" };

const KINDS = new Set<RailEvidenceKind>(["product", "workspace", "web", "memory"]);

function validLimit(limit: number): boolean {
  return Number.isInteger(limit) && limit >= 1 && limit <= 12;
}

function mapRow(value: unknown): RailEvidence | null {
  if (!value || typeof value !== "object") return null;
  const row = value as KnowledgeRow;
  if (
    typeof row.evidence_id !== "string" ||
    typeof row.source_type !== "string" ||
    !KINDS.has(row.source_type as RailEvidenceKind) ||
    typeof row.source_id !== "string" ||
    typeof row.title !== "string" ||
    typeof row.content !== "string" ||
    typeof row.checked_at !== "string"
  ) {
    return null;
  }
  return {
    id: row.evidence_id,
    kind: row.source_type as RailEvidenceKind,
    sourceId: row.source_id,
    title: row.title,
    url: typeof row.url === "string" ? row.url : undefined,
    content: row.content,
    publishedAt: typeof row.published_at === "string" ? row.published_at : undefined,
    checkedAt: row.checked_at,
    workspaceId: typeof row.workspace_id === "string" ? row.workspace_id : undefined,
    metadata:
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : undefined,
  };
}

function failure(error: { code?: string; message?: string } | null): RpcResult {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if (code === "42501" || /permission|unauthorized|workspace|member|denied/i.test(message)) {
    return { ok: false, code: "unauthorized" };
  }
  return { ok: false, code: "unavailable" };
}

export async function searchRailWorkspaceKnowledge(input: {
  workspaceId: string;
  query: string;
  limit: number;
  filters?: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<RpcResult> {
  const workspaceId = input.workspaceId.trim();
  const query = input.query.trim();
  if (!workspaceId || !query || query.length > 500 || !validLimit(input.limit)) {
    return { ok: false, code: "invalid" };
  }
  if (input.signal?.aborted) return { ok: false, code: "unavailable" };
  try {
    const client = await createSupabaseServerClient();
    let request = client.rpc("rail_search_workspace_knowledge", {
      p_workspace: workspaceId,
      p_query: query,
      p_limit: input.limit,
      p_filters: input.filters ?? {},
    });
    if (input.signal) request = request.abortSignal(input.signal);
    const { data, error } = await request;
    if (error) return failure(error);
    const evidence = (Array.isArray(data) ? data : [])
      .map(mapRow)
      .filter((row): row is RailEvidence => row !== null);
    return { ok: true, evidence };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

export async function searchRailGlobalKnowledge(input: {
  query: string;
  limit: number;
  signal?: AbortSignal;
}): Promise<RpcResult> {
  const query = input.query.trim();
  if (!query || query.length > 500 || !validLimit(input.limit)) {
    return { ok: false, code: "invalid" };
  }
  if (input.signal?.aborted) return { ok: false, code: "unavailable" };
  try {
    const client = await createSupabaseServerClient();
    let request = client.rpc("rail_search_global_knowledge", {
      p_query: query,
      p_limit: input.limit,
    });
    if (input.signal) request = request.abortSignal(input.signal);
    const { data, error } = await request;
    if (error) return failure(error);
    const evidence = (Array.isArray(data) ? data : [])
      .map(mapRow)
      .filter((row): row is RailEvidence => row !== null && row.kind === "product");
    return { ok: true, evidence };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}
