import "server-only";

import type { AnalysisDocument } from "@/lib/analysis/document";
import { MOCK_ANALYSES, MOCK_ANALYSIS_REVISION } from "@/lib/mock/previews";
import { enqueueRailIndexSafely } from "@/lib/rail/index-worker";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, writeScope } from "@/lib/workspaces/scoped";

export type AnalysisSummary = {
  id: string;
  currentRevision: number;
  origin: string;
  updatedAt: string;
};

export type StoredAnalysis = AnalysisSummary & {
  workspaceId: string;
  revision: number;
  document: AnalysisDocument;
};

export type SaveResult =
  | { ok: true; revision: number }
  | { ok: false; reason: "no_workspace" | "conflict" | "write_failed"; revision?: number };

function summary(row: Record<string, unknown>): AnalysisSummary {
  return {
    id: String(row.id),
    currentRevision: Number(row.current_revision),
    origin: String(row.origin ?? "manual"),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export type AnalysesRead =
  | { status: "ok"; value: AnalysisSummary[] }
  | { status: "empty" }
  | { status: "error" };

/** Typed analysis list: absence and query failure stay distinguishable. */
export async function readAnalysesResult(): Promise<AnalysesRead> {
  if (appVariant() === "mockup") {
    return { status: "ok", value: MOCK_ANALYSES.map((row) => summary(row)) };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { status: "empty" };
    const { data, error } = await supabaseAdmin()
      .from("analyses")
      .select("id,current_revision,origin,updated_at")
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false });
    if (error) return { status: "error" };
    if (!data?.length) return { status: "empty" };
    return {
      status: "ok",
      value: (data ?? []).map((row) => summary(row as Record<string, unknown>)),
    };
  } catch {
    return { status: "error" };
  }
}

/** List analyses in the active workspace; mockup uses offline fixtures. */
export async function listAnalyses(): Promise<AnalysisSummary[]> {
  const result = await readAnalysesResult();
  return result.status === "ok" ? result.value : [];
}

/** Open one revision by analysis ID; a foreign workspace cannot read it. */
export async function getAnalysis(id: string, revision?: number): Promise<StoredAnalysis | null> {
  if (appVariant() === "mockup") {
    if (
      id !== MOCK_ANALYSIS_REVISION.id ||
      (revision !== undefined && revision !== MOCK_ANALYSIS_REVISION.revision)
    )
      return null;
    return {
      ...summary(MOCK_ANALYSIS_REVISION),
      workspaceId: String(MOCK_ANALYSIS_REVISION.workspace_id),
      revision: Number(MOCK_ANALYSIS_REVISION.revision),
      document: MOCK_ANALYSIS_REVISION.document as AnalysisDocument,
    };
  }
  const workspaceId = await activeWorkspaceId();
  if (!workspaceId) return null;
  let query = supabaseAdmin()
    .from("analysis_revisions")
    .select("revision,document,created_at,analyses!inner(current_revision,origin,updated_at)")
    .eq("workspace_id", workspaceId)
    .eq("analysis_id", id);
  if (revision) query = query.eq("revision", revision);
  const { data } = await query.order("revision", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const row = data as unknown as {
    revision: number;
    document: AnalysisDocument;
    analyses?:
      | Array<{ current_revision: number; origin: string; updated_at: string }>
      | { current_revision: number; origin: string; updated_at: string };
  };
  const header = Array.isArray(row.analyses) ? row.analyses[0] : row.analyses;
  return {
    ...summary({
      id,
      current_revision: header?.current_revision,
      origin: header?.origin,
      updated_at: header?.updated_at,
    }),
    workspaceId,
    revision: Number(row.revision),
    document: row.document as AnalysisDocument,
  };
}

/** Create an analysis header in the active workspace. */
export async function createAnalysis(origin: "manual" | "file_import" = "manual"): Promise<string> {
  if (appVariant() === "mockup") return "mock-a";
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { data, error } = await supabaseAdmin()
    .from("analyses")
    .insert({ workspace_id: scope.workspaceId, created_by: scope.ownerId, origin })
    .select("id")
    .single();
  if (error) throw new Error(`analysis create: ${error.message}`);
  return String((data as { id: string }).id);
}

/** Save an observed or suggested keyword as its own search profile for a manual run. */
export async function saveSearchKeyword(keyword: string): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("profiles")
    .upsert(
      {
        user_id: scope.ownerId,
        workspace_id: scope.workspaceId,
        name: keyword,
        keywords: [keyword],
        sources: [],
      },
      { onConflict: "workspace_id,name" },
    );
  if (error) throw new Error(`keyword profile write: ${error.message}`);
}

/** Find an already-imported revision so a retried confirmation creates one copy. */
export async function findImportByRequest(
  requestId: string,
): Promise<{ analysisId: string; revision: number } | null> {
  if (appVariant() === "mockup") return null;
  const scope = await writeScope();
  if (!scope.workspaceId) return null;
  const { data } = await supabaseAdmin()
    .from("analysis_revisions")
    .select("analysis_id,revision")
    .eq("workspace_id", scope.workspaceId)
    .eq("request_id", requestId)
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const row = data as { analysis_id: string; revision: number };
  return { analysisId: String(row.analysis_id), revision: Number(row.revision) };
}

/** Append a revision through the atomic SQL function, with conflict and replay support. */
export async function saveRevision(input: {
  analysisId: string;
  expectedRevision: number;
  document: AnalysisDocument;
  requestId?: string;
}): Promise<SaveResult> {
  if (appVariant() === "mockup") {
    return { ok: true, revision: input.expectedRevision + 1 };
  }
  const scope = await writeScope();
  if (!scope.workspaceId) return { ok: false, reason: "no_workspace" };
  const { data, error } = await supabaseAdmin().rpc("save_analysis_revision", {
    p_workspace: scope.workspaceId,
    p_analysis: input.analysisId,
    p_expected_revision: input.expectedRevision,
    p_document: input.document,
    p_request_id: input.requestId ?? null,
    p_user: scope.ownerId,
  });
  if (error) return { ok: false, reason: "write_failed" };
  const result = (data ?? [])[0] as
    | { revision: number; replay: boolean; conflict: boolean }
    | undefined;
  if (!result) return { ok: false, reason: "write_failed" };
  if (result.conflict) return { ok: false, reason: "conflict", revision: result.revision };
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "update",
    sourceType: "analyses",
    sourceId: input.analysisId,
    payload: {
      title: "Analysis revision",
      content: JSON.stringify(input.document),
      metadata: { revision: result.revision },
    },
  });
  return { ok: true, revision: result.revision };
}
