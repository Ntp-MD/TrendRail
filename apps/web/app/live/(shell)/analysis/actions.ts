"use server";

import "server-only";

import { PROMPT_VERSION } from "@/lib/ai/contracts";
import { draftAnalysisWithSource } from "@/lib/ai/provider";
import { refundQuota, reserveQuota } from "@/lib/ai/quota";
import { saveContent } from "@/lib/ai/store";
import type { AnalysisAssistInput } from "@/lib/analysis/assist";
import { type AnalysisDocument, parseImport, validateDocument } from "@/lib/analysis/document";
import { findingDraft, findingIdeasHref } from "@/lib/analysis/finding-draft";
import { findingDraftKey } from "@/lib/analysis/finding-draft-key";
import {
  createAnalysis,
  findImportByRequest,
  getAnalysis,
  saveRevision,
  saveSearchKeyword,
} from "@/lib/data/analysis-store";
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

/** Carry a finding and its cited passages into Ideas as a content draft. */
export async function handoffFindingToIdeas(
  analysisId: string,
  revision: number,
  findingId: string,
) {
  await gate();
  const stored = await getAnalysis(analysisId, revision);
  if (!stored) throw new Error("analysis not found");
  const finding = stored.document.findings.find((item) => item.id === findingId);
  if (!finding) throw new Error("finding not found");
  const cited = stored.document.snapshots.filter((snapshot) =>
    finding.snapshotIds.includes(snapshot.id),
  );
  const anchor = cited[0]?.itemId || cited[0]?.url;
  if (!anchor) throw new Error("finding has no cited passage");

  const draft = findingDraft(stored.document, findingId);
  if (!draft) throw new Error("finding has no cited passage");
  await saveContent(findingDraftKey(analysisId, revision, findingId), { draft });
  return {
    ok: true as const,
    itemId: anchor,
    style: "formal" as const,
    href: findingIdeasHref(analysisId, revision, findingId),
  };
}

/** Save a keyword for a later manual search, with observed/suggested rules enforced. */
export async function saveKeywordForSearch(
  analysisId: string,
  revision: number,
  keywordId: string,
) {
  await gate();
  const stored = await getAnalysis(analysisId, revision);
  if (!stored) throw new Error("analysis not found");
  const keyword = stored.document.keywords.find((item) => item.id === keywordId);
  if (!keyword) throw new Error("keyword not found");
  const finding = stored.document.findings.find((item) => item.id === keyword.findingId);
  if (!finding) throw new Error("keyword citation is missing");
  const excerpts = stored.document.snapshots
    .filter((snapshot) => finding.snapshotIds.includes(snapshot.id))
    .map((snapshot) => snapshot.excerpt.toLowerCase());
  if (
    keyword.observed &&
    !excerpts.some((excerpt) => excerpt.includes(keyword.text.toLowerCase()))
  ) {
    throw new Error("an observed keyword must occur in its cited passage");
  }
  if (!keyword.observed && !keyword.rationale.trim()) {
    throw new Error("a suggested keyword needs a rationale");
  }
  await saveSearchKeyword(keyword.text);
  return { ok: true as const, keyword: keyword.text };
}

/** Synthesize structured comparison offers, cited findings, and coverage gaps from selected evidence. */
export async function draftAnalysisFromEvidence(input: AnalysisAssistInput) {
  await gate();
  const question = typeof input?.question === "string" ? input.question.trim() : "";
  if (!question) throw new Error("question is required");
  const snapshots = Array.isArray(input?.snapshots) ? input.snapshots.slice(0, 20) : [];
  if (!snapshots.length) throw new Error("select at least one evidence item");

  const reservation = await reserveQuota();
  if (!reservation.allowed) {
    return {
      ok: false as const,
      error: "quota_exhausted" as const,
      limit: reservation.limit,
      period: reservation.period,
    };
  }

  const normalized: AnalysisAssistInput = {
    question: question.slice(0, 500),
    snapshots: snapshots.map((s) => ({
      ...s,
      excerpt: String(s.excerpt ?? "").slice(0, 400),
    })),
    context: input.context ?? {},
    lang: input.lang === "en" ? "en" : "th",
  };
  let assistResult: Awaited<ReturnType<typeof draftAnalysisWithSource>>;
  try {
    assistResult = await draftAnalysisWithSource(normalized);
  } catch (error) {
    try {
      await refundQuota(reservation.period);
    } catch {
      // Best-effort refund
    }
    throw error;
  }
  const { draft, source, provider, model } = assistResult;
  let remainingQuota = reservation.remaining;
  if (source !== "llm") {
    try {
      const refunded = await refundQuota(reservation.period);
      remainingQuota = refunded.remaining;
    } catch {
      remainingQuota = Math.min(reservation.limit, reservation.remaining + 1);
    }
  }
  return {
    ok: true as const,
    source,
    draft,
    remainingQuota,
    limit: reservation.limit,
    period: reservation.period,
    provenance: {
      mode: "owner" as const,
      provider: source === "llm" ? ((provider ?? "gemini") as "sensenova" | "gemini") : ("fallback" as const),
      ...(model && source === "llm" ? { model } : {}),
      promptVersion: PROMPT_VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
}
