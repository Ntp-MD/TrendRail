"use server";

import { revalidatePath } from "next/cache";
import {
  type AiConclusion,
  type AiDraft,
  type AiSwot,
  assertNoSecretsInPayload,
  type BrainProvenance,
  isAiConclusion,
  isAiDraft,
  isAiSwot,
  isContentFormat,
  isContentStyle,
  isPlanCalendar,
  isPlanPillars,
  isPlanStep,
  isPlanStrategy,
  type PlanDay,
  type PlanPillar,
  type PlanStrategy,
  PROMPT_VERSION,
  validateProvenance,
} from "@/lib/ai/contracts";
import {
  conclusionScopeKey,
  contentScopeKey,
  planScopeKey,
  saveConclusion,
  saveContent,
  savePlan,
  saveSwot,
} from "@/lib/ai/store";
import { assertWritable } from "@/lib/variant";
import { requireActorId, requireWorkspacePermission } from "@/lib/workspaces/scoped";

async function validateClientSave(rawPayload: unknown, rawProvenance: unknown): Promise<BrainProvenance> {
  assertWritable();
  await requireWorkspacePermission("items.manage");

  const secretCheck = assertNoSecretsInPayload({ payload: rawPayload, provenance: rawProvenance });
  if (!secretCheck.ok) {
    throw new Error(`secret fields not permitted (${secretCheck.key})`);
  }

  const provenance = validateProvenance(rawProvenance);
  if (!provenance || (provenance.mode !== "client_api" && provenance.mode !== "client_mcp")) {
    throw new Error("invalid client brain provenance");
  }
  const actorId = await requireActorId();
  return {
    ...provenance,
    promptVersion: provenance.promptVersion ?? PROMPT_VERSION,
    generatedAt: provenance.generatedAt ?? new Date().toISOString(),
    actorId,
  };
}

/** Save a validated browser-generated or copy/paste Conclusion without spending Owner quota. */
export async function saveClientConclusionAction(input: {
  scope: { keyword?: string; keywords?: string[]; days?: number };
  conclusion: AiConclusion;
  provenance: BrainProvenance;
  itemCount?: number;
  sources?: string[];
}) {
  const provenance = await validateClientSave(input.conclusion, input.provenance);
  if (!isAiConclusion(input.conclusion)) {
    throw new Error("invalid conclusion payload");
  }
  const scopeKey = conclusionScopeKey(input.scope ?? {});
  await saveConclusion(scopeKey, input.conclusion, {
    generatedAt: provenance.generatedAt,
    itemCount: input.itemCount,
    sources: input.sources,
    origin: "llm",
    mode: provenance.mode,
    provider: provenance.provider,
    model: provenance.model,
    promptVersion: provenance.promptVersion,
    actorId: provenance.actorId,
  });
  revalidatePath("/live");
  revalidatePath("/live/ideas");
  return { ok: true as const, scopeKey };
}

/** Save a validated browser-generated or copy/paste SWOT without spending Owner quota. */
export async function saveClientSwotAction(input: {
  scopeKey: string;
  swot: AiSwot;
  provenance: BrainProvenance;
  itemCount?: number;
  sources?: string[];
}) {
  const provenance = await validateClientSave(input.swot, input.provenance);
  if (!isAiSwot(input.swot)) {
    throw new Error("invalid swot payload");
  }
  const key = input.scopeKey.trim();
  if (!key || !key.includes("|days:")) throw new Error("invalid swot scope key");
  await saveSwot(key, input.swot, {
    generatedAt: provenance.generatedAt,
    itemCount: input.itemCount,
    sources: input.sources,
    origin: "llm",
    mode: provenance.mode,
    provider: provenance.provider,
    model: provenance.model,
    promptVersion: provenance.promptVersion,
    actorId: provenance.actorId,
  });
  revalidatePath("/live");
  return { ok: true as const, scopeKey: key };
}

/** Save a validated browser-generated or copy/paste Content draft without spending Owner quota. */
export async function saveClientContentAction(input: {
  itemId: string;
  style: string;
  format: string;
  draft: AiDraft;
  provenance: BrainProvenance;
}) {
  const provenance = await validateClientSave(input.draft, input.provenance);
  if (!isContentStyle(input.style) || !isContentFormat(input.format) || !isAiDraft(input.draft)) {
    throw new Error("invalid content payload");
  }
  const scopeKey = contentScopeKey(input.itemId, input.style, input.format);
  await saveContent(scopeKey, input.draft, {
    generatedAt: provenance.generatedAt,
    origin: "llm",
    mode: provenance.mode,
    provider: provenance.provider,
    model: provenance.model,
    promptVersion: provenance.promptVersion,
    actorId: provenance.actorId,
  });
  revalidatePath("/live/ideas");
  return { ok: true as const, scopeKey };
}

/** Save a validated browser-generated or copy/paste Plan step without spending Owner quota. */
export async function saveClientPlanAction(input: {
  planId?: string;
  step: string;
  data: PlanStrategy | PlanPillar[] | PlanDay[];
  provenance: BrainProvenance;
}) {
  const provenance = await validateClientSave(input.data, input.provenance);
  if (!isPlanStep(input.step)) throw new Error("invalid plan step");
  const scopeKey = planScopeKey(input.planId ?? "default", input.step);
  const meta = {
    generatedAt: provenance.generatedAt,
    origin: "llm" as const,
    mode: provenance.mode,
    provider: provenance.provider,
    model: provenance.model,
    promptVersion: provenance.promptVersion,
    actorId: provenance.actorId,
  };
  if (input.step === "strategy") {
    if (!isPlanStrategy(input.data)) throw new Error("invalid strategy payload");
    await savePlan(scopeKey, { strategy: input.data, meta });
  } else if (input.step === "pillars") {
    if (!isPlanPillars(input.data)) throw new Error("invalid pillars payload");
    await savePlan(scopeKey, { pillars: input.data, approved: false, meta });
  } else {
    if (!isPlanCalendar(input.data)) throw new Error("invalid calendar payload");
    await savePlan(scopeKey, { calendar: input.data, meta });
  }
  revalidatePath("/live/plan");
  return { ok: true as const, scopeKey };
}
