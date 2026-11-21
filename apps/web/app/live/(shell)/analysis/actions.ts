"use server";

import "server-only";

import {
  type AnalysisDocument,
  parseImport,
  validateDocument,
} from "@/lib/analysis/document";
import { createAnalysis, findImportByRequest, saveRevision } from "@/lib/data/analysis-store";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

async function gate(): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
}

/** Create an empty analysis header before the first revision is saved. */
export async function createAnalysisAction() {
  await gate();
  return createAnalysis("manual");
}

/** Append a revision only when the editor's expected revision is still current. */
export async function saveAnalysis(
  analysisId: string,
  expectedRevision: number,
  document: unknown,
) {
  await gate();
  const errors = validateDocument(document);
  if (errors.length) throw new Error(`invalid analysis: ${errors.join("; ")}`);
  return saveRevision({
    analysisId,
    expectedRevision,
    document: document as AnalysisDocument,
  });
}

/** Import a portable file into a new analysis; invalid files leave the workspace untouched. */
export async function importAnalysis(file: File, requestId: string) {
  await gate();
  const parsed = parseImport(await file.text());
  if (!parsed.ok) throw new Error(`invalid analysis file: ${parsed.errors.join("; ")}`);
  const existing = await findImportByRequest(requestId);
  if (existing) return { ok: true as const, ...existing };
  const analysisId = await createAnalysis("file_import");
  const saved = await saveRevision({
    analysisId,
    expectedRevision: 0,
    document: parsed.document,
    requestId,
  });
  if (!saved.ok) throw new Error(`analysis import failed: ${saved.reason}`);
  return { ok: true as const, analysisId, revision: saved.revision };
}
