import "server-only";

import {
  type AiConclusion,
  type AiDraft,
  type AiSwot,
  type BrainMode,
  type BrainProvider,
  type BusinessProfile,
  type ContentFormat,
  type ContentStyle,
  isAiConclusion,
  isAiDraft,
  isAiSwot,
  isBrainMode,
  isBrainProvider,
  isBusinessProfile,
  isContentFormat,
  isContentStyle,
  isPlanCalendar,
  isPlanPillars,
  isPlanStrategy,
  type PlanDay,
  type PlanInput,
  type PlanPillar,
  type PlanStrategy,
} from "@/lib/ai/contracts";
import { MOCK_AI_CONCLUSION, MOCK_AI_PLAN, mockDraftFor } from "@/lib/mock/fixtures";
import { enqueueRailIndexSafely } from "@/lib/rail/index-worker";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, writeScope } from "@/lib/workspaces/scoped";

export const CONCLUSION_KIND = "conclusion" as const;

export type AiOutputMeta = {
  generatedAt?: string;
  itemCount?: number;
  sources?: string[];
  origin?: "llm" | "fallback" | "fixture";
  mode?: BrainMode;
  provider?: BrainProvider;
  model?: string;
  promptVersion?: string;
  actorId?: string;
};

function shortMetaString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maxLen ? trimmed : undefined;
}

function readMeta(payload: unknown, updatedAt?: unknown): AiOutputMeta | null {
  const rawMeta =
    payload && typeof payload === "object" ? (payload as { meta?: unknown }).meta : undefined;
  const metaObj =
    rawMeta && typeof rawMeta === "object" ? (rawMeta as Record<string, unknown>) : null;
  const generatedAt =
    typeof metaObj?.generatedAt === "string"
      ? metaObj.generatedAt
      : typeof updatedAt === "string"
        ? updatedAt
        : undefined;
  const itemCount =
    typeof metaObj?.itemCount === "number" && Number.isFinite(metaObj.itemCount)
      ? metaObj.itemCount
      : undefined;
  const sources = Array.isArray(metaObj?.sources)
    ? metaObj.sources.filter((s): s is string => typeof s === "string" && s.length > 0)
    : undefined;
  const origin =
    metaObj?.origin === "llm" || metaObj?.origin === "fallback" || metaObj?.origin === "fixture"
      ? metaObj.origin
      : undefined;
  const mode = isBrainMode(metaObj?.mode) ? metaObj.mode : undefined;
  const provider = isBrainProvider(metaObj?.provider) ? metaObj.provider : undefined;
  const model = shortMetaString(metaObj?.model, 160);
  const promptVersion = shortMetaString(metaObj?.promptVersion, 80);
  const actorId = shortMetaString(metaObj?.actorId, 128);

  if (
    !generatedAt &&
    itemCount === undefined &&
    !sources?.length &&
    !origin &&
    !mode &&
    !provider &&
    !model
  ) {
    return null;
  }
  return {
    generatedAt,
    itemCount,
    sources,
    origin,
    ...(mode ? { mode } : {}),
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(promptVersion ? { promptVersion } : {}),
    ...(actorId ? { actorId } : {}),
  };
}

export type ConclusionScope = {
  keyword?: string;
  keywords?: string[];
  days?: number;
  /** Defaults to today (UTC); scope_key is per day so refresh reuses the row. */
  date?: string;
};

/** scope_key per plan: keyword/days fingerprint + date. */
export function conclusionScopeKey(scope: ConclusionScope): string {
  const key =
    (scope.keyword ?? "").trim() ||
    (scope.keywords ?? [])
      .map((word) => word.trim())
      .filter(Boolean)
      .join(",") ||
    "all";
  const date = scope.date ?? new Date().toISOString().slice(0, 10);
  return `kw:${key}|days:${Number(scope.days) || 0}|${date}`;
}

/** Stored conclusion for a scope; mockup returns the fixture (no DB). Never throws. */
export async function getConclusion(
  scopeKey: string,
): Promise<{ conclusion: AiConclusion | null; stored: boolean; meta: AiOutputMeta | null }> {
  if (appVariant() === "mockup") {
    return {
      conclusion: MOCK_AI_CONCLUSION,
      stored: true,
      meta: {
        generatedAt: "2026-11-21T00:00:00Z",
        itemCount: 12,
        sources: ["gnews", "youtube", "fbads"],
        origin: "fixture",
        mode: "owner",
        provider: "fixture",
        model: "sensenova-6.8-flash",
      },
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { conclusion: null, stored: false, meta: null };
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload,updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", CONCLUSION_KIND)
      .eq("scope_key", scopeKey)
      .maybeSingle();
    if (error || !data) return { conclusion: null, stored: false, meta: null };
    const row = data as { payload: unknown; updated_at?: unknown };
    if (!isAiConclusion(row.payload)) return { conclusion: null, stored: false, meta: null };
    return {
      conclusion: row.payload,
      stored: true,
      meta: readMeta(row.payload, row.updated_at),
    };
  } catch {
    // A missing table/row must never break the page — callers render Generate instead.
    return { conclusion: null, stored: false, meta: null };
  }
}

/** Upsert the conclusion row for a scope (regeneration rewrites the same row). */
export async function saveConclusion(
  scopeKey: string,
  conclusion: AiConclusion,
  meta?: AiOutputMeta,
): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("ai_outputs")
    .upsert(
      {
        workspace_id: scope.workspaceId,
        kind: CONCLUSION_KIND,
        scope_key: scopeKey,
        payload: meta ? { ...conclusion, meta } : conclusion,
      },
      { onConflict: "workspace_id,kind,scope_key" },
    );
  if (error) throw new Error(`conclusion write: ${error.message}`);
}

/* ------------------------------------------------------------------ */
/* Phase 2 — stored content drafts (kind='content').                   */
/* ------------------------------------------------------------------ */

export const CONTENT_KIND = "content" as const;

/** scope_key per plan: item id + style + format (different styles keep separate drafts). */
export function contentScopeKey(itemId: string, style: string, format: string): string {
  return `item:${itemId?.trim() || "unknown"}|style:${style}|format:${format}`;
}

/** Extract a validated style × format pair from a content scope key (fixture lookup). */
export function parseContentScopeKey(scopeKey: string): {
  style: ContentStyle;
  format: ContentFormat;
} | null {
  const match = /\|style:([^|]+)\|format:(.+)$/.exec(scopeKey);
  if (!match) return null;
  const [, style, format] = match;
  if (!isContentStyle(style) || !isContentFormat(format)) return null;
  return { style, format };
}

/** Stored draft + provenance metadata for an item + style + format; mockup uses fixtures. */
export async function getContentWithMeta(
  scopeKey: string,
): Promise<{ draft: AiDraft | null; stored: boolean; meta: AiOutputMeta | null }> {
  if (appVariant() === "mockup") {
    const parsed = parseContentScopeKey(scopeKey);
    return {
      draft: parsed ? mockDraftFor(parsed.style, parsed.format) : mockDraftFor("casual", "คลิปสั้น"),
      stored: true,
      meta: {
        generatedAt: "2026-11-21T00:00:00Z",
        origin: "fixture",
        mode: "owner",
        provider: "fixture",
      },
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { draft: null, stored: false, meta: null };
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload,updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", CONTENT_KIND)
      .eq("scope_key", scopeKey)
      .maybeSingle();
    if (error || !data) return { draft: null, stored: false, meta: null };
    const row = data as { payload: unknown; updated_at?: unknown };
    if (!isAiDraft(row.payload)) return { draft: null, stored: false, meta: null };
    return {
      draft: { draft: row.payload.draft },
      stored: true,
      meta: readMeta(row.payload, row.updated_at),
    };
  } catch {
    // A missing table/row must never break the page — callers render Generate instead.
    return { draft: null, stored: false, meta: null };
  }
}

/** Stored draft for an item + style + format; mockup returns the fixture (no DB). */
export async function getContent(
  scopeKey: string,
): Promise<{ draft: AiDraft | null; stored: boolean }> {
  const result = await getContentWithMeta(scopeKey);
  return { draft: result.draft, stored: result.stored };
}

/** Upsert the draft row for an item + style + format (regeneration rewrites it). */
export async function saveContent(
  scopeKey: string,
  draft: AiDraft,
  meta?: AiOutputMeta,
): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("ai_outputs")
    .upsert(
      {
        workspace_id: scope.workspaceId,
        kind: CONTENT_KIND,
        scope_key: scopeKey,
        payload: meta ? { ...draft, meta } : draft,
      },
      { onConflict: "workspace_id,kind,scope_key" },
    );
  if (error) throw new Error(`content write: ${error.message}`);
}

/* ------------------------------------------------------------------ */
/* Phase 3 — stored content plans (kind='plan'). One scope key per    */
/* plan + step; the payload holds that step's state (interview,      */
/* drafts, approvals). No new tables.                                  */
/* ------------------------------------------------------------------ */

export const PLAN_KIND = "plan" as const;

export const PLAN_DEFAULT_ID = "default" as const;

/** scope_key per plan: one row per plan id + step (strategy/pillars/calendar). */
export function planScopeKey(planId: string, step: string): string {
  return `plan:${planId?.trim() || PLAN_DEFAULT_ID}|step:${step}`;
}

/** Extract the step suffix from a plan scope key (null when unparseable). */
export function parsePlanStep(scopeKey: string): string | null {
  const match = /\|step:([^|]+)$/.exec(scopeKey);
  return match?.[1]?.trim() ? match[1].trim() : null;
}

/** Everything one plan row may hold: interview answers, step drafts, approvals. */
export type PlanPayload = {
  input?: PlanInput;
  strategy?: PlanStrategy | null;
  pillars?: PlanPillar[] | null;
  /** F2 pillars approved by the user — F3 generation requires this. */
  approved?: boolean;
  calendar?: PlanDay[] | null;
  meta?: AiOutputMeta;
};

function isPlanInputValue(value: unknown): value is PlanInput {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.product === "string" &&
    typeof record.audience === "string" &&
    typeof record.goal === "string"
  );
}

export function isPlanPayload(value: unknown): value is PlanPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.input !== undefined && !isPlanInputValue(record.input)) return false;
  if (record.strategy !== undefined && record.strategy !== null && !isPlanStrategy(record.strategy))
    return false;
  if (record.pillars !== undefined && record.pillars !== null && !isPlanPillars(record.pillars))
    return false;
  if (record.approved !== undefined && typeof record.approved !== "boolean") return false;
  if (record.calendar !== undefined && record.calendar !== null && !isPlanCalendar(record.calendar))
    return false;
  return true;
}

/** Stored plan row + provenance metadata; mockup returns fixture state (no DB). */
export async function getPlanWithMeta(scopeKey: string): Promise<{
  plan: PlanPayload | null;
  stored: boolean;
  meta: AiOutputMeta | null;
  failed?: boolean;
}> {
  if (appVariant() === "mockup") {
    return {
      plan: {
        input: MOCK_AI_PLAN.input,
        strategy: MOCK_AI_PLAN.strategy,
        pillars: MOCK_AI_PLAN.pillars,
        approved: true,
        calendar: MOCK_AI_PLAN.calendar,
      },
      stored: true,
      meta: {
        generatedAt: "2026-11-21T00:00:00Z",
        origin: "fixture",
        mode: "owner",
        provider: "fixture",
      },
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { plan: null, stored: false, meta: null };
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload,updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", PLAN_KIND)
      .eq("scope_key", scopeKey)
      .maybeSingle();
    if (error) return { plan: null, stored: false, meta: null, failed: true };
    if (!data) return { plan: null, stored: false, meta: null };
    const row = data as { payload: unknown; updated_at?: unknown };
    if (!isPlanPayload(row.payload)) return { plan: null, stored: false, meta: null };
    return { plan: row.payload, stored: true, meta: readMeta(row.payload, row.updated_at) };
  } catch {
    // A missing table/row must never break the page — callers render Generate instead.
    return { plan: null, stored: false, meta: null, failed: true };
  }
}

/** Stored plan row; mockup returns the fixture state (no DB). Never throws. */
export async function getPlan(
  scopeKey: string,
): Promise<{ plan: PlanPayload | null; stored: boolean }> {
  const result = await getPlanWithMeta(scopeKey);
  return { plan: result.plan, stored: result.stored };
}

/** Upsert one plan step row (regeneration rewrites the same row). */
export async function savePlan(scopeKey: string, plan: PlanPayload): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin().from("ai_outputs").upsert(
    {
      workspace_id: scope.workspaceId,
      kind: PLAN_KIND,
      scope_key: scopeKey,
      payload: plan,
    },
    { onConflict: "workspace_id,kind,scope_key" },
  );
  if (error) throw new Error(`plan write: ${error.message}`);
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "update",
    sourceType: "plan",
    sourceId: scopeKey,
    payload: {
      title: "Content plan",
      content: JSON.stringify(plan),
      metadata: { scopeKey },
    },
  });
}

/* ------------------------------------------------------------------ */
/* Business profile + quota (one row per workspace, scope_key fixed).  */
/* ------------------------------------------------------------------ */

export const PROFILE_KIND = "profile" as const;
export const QUOTA_KIND = "quota" as const;
export const USAGE_KIND = "usage" as const;
export const SWOT_KIND = "swot" as const;

const SINGLETON_SCOPE = "default" as const;

/** Quota payload: owner-set byte cap, null = unlimited. */
export type WorkspaceQuota = { maxBytes: number | null };

export function isWorkspaceQuota(value: unknown): value is WorkspaceQuota {
  if (!value || typeof value !== "object") return false;
  const maxBytes = (value as { maxBytes?: unknown }).maxBytes;
  return maxBytes === null || maxBytes === undefined || typeof maxBytes === "number";
}

/** Prompt budget for the profile block (chars); longer profiles truncate with a marker. */
export { PROFILE_BUDGET } from "@/lib/ai/contracts";
export { profileBlock } from "@/lib/ai/prompts";

/** Typed read result so Rail can distinguish "nothing saved" from "read failed". */
export type TypedRead<T> =
  | { status: "ok"; value: T; updatedAt?: string }
  | { status: "empty" }
  | { status: "error" };

/** Saved profile with typed absence/failure; mockup returns the fixture (no DB). */
export async function readBusinessProfileResult(): Promise<TypedRead<BusinessProfile>> {
  if (appVariant() === "mockup") {
    const { MOCK_BUSINESS_PROFILE } = await import("@/lib/mock/fixtures");
    return { status: "ok", value: { ...MOCK_BUSINESS_PROFILE } };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { status: "empty" };
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload,updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", PROFILE_KIND)
      .eq("scope_key", SINGLETON_SCOPE)
      .maybeSingle();
    if (error) return { status: "error" };
    if (!data) return { status: "empty" };
    const row = data as { payload: unknown; updated_at?: unknown };
    if (!isBusinessProfile(row.payload)) return { status: "empty" };
    return {
      status: "ok",
      value: row.payload,
      updatedAt: typeof row.updated_at === "string" ? row.updated_at : undefined,
    };
  } catch {
    return { status: "error" };
  }
}

/** Saved profile; mockup returns the fixture (no DB). Never throws. */
export async function getBusinessProfile(): Promise<BusinessProfile | null> {
  const result = await readBusinessProfileResult();
  return result.status === "ok" ? result.value : null;
}

/** Upsert the workspace profile (Settings save — never touches LLM quota). */
export async function saveBusinessProfile(profile: BusinessProfile): Promise<void> {
  if (appVariant() === "mockup") return;
  if (!isBusinessProfile(profile)) throw new Error("profile invalid");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin().from("ai_outputs").upsert(
    {
      workspace_id: scope.workspaceId,
      kind: PROFILE_KIND,
      scope_key: SINGLETON_SCOPE,
      payload: profile,
    },
    { onConflict: "workspace_id,kind,scope_key" },
  );
  if (error) throw new Error(`profile write: ${error.message}`);
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "update",
    sourceType: "profile",
    sourceId: SINGLETON_SCOPE,
    payload: {
      title: profile.business_name || "Business profile",
      content: JSON.stringify(profile),
      metadata: { scopeKey: SINGLETON_SCOPE },
    },
  });
}

/** Saved byte cap; null = unlimited (no row, invalid, or non-positive). */
export async function getQuotaBytes(): Promise<number | null> {
  if (appVariant() === "mockup") {
    const { MOCK_QUOTA } = await import("@/lib/mock/fixtures");
    return MOCK_QUOTA.maxBytes;
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return null;
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload")
      .eq("workspace_id", workspaceId)
      .eq("kind", QUOTA_KIND)
      .eq("scope_key", SINGLETON_SCOPE)
      .maybeSingle();
    if (error || !data) return null;
    const payload = (data as { payload: unknown }).payload;
    if (!isWorkspaceQuota(payload)) return null;
    const maxBytes = (payload as WorkspaceQuota).maxBytes;
    return typeof maxBytes === "number" && Number.isFinite(maxBytes) && maxBytes > 0
      ? maxBytes
      : null;
  } catch {
    return null;
  }
}

const MIN_QUOTA_BYTES = 1024 * 1024;

/** Upsert the workspace byte cap (owner-only; enforced by the caller action). */
export async function saveQuotaBytes(maxBytes: number | null): Promise<void> {
  if (appVariant() === "mockup") return;
  if (maxBytes !== null && (!Number.isFinite(maxBytes) || maxBytes < MIN_QUOTA_BYTES)) {
    throw new Error("quota invalid");
  }
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin().from("ai_outputs").upsert(
    {
      workspace_id: scope.workspaceId,
      kind: QUOTA_KIND,
      scope_key: SINGLETON_SCOPE,
      payload: { maxBytes },
    },
    { onConflict: "workspace_id,kind,scope_key" },
  );
  if (error) throw new Error(`quota write: ${error.message}`);
}

/* ------------------------------------------------------------------ */
/* SWOT cache (kind='swot', conclusion-style scope fingerprint).        */
/* ------------------------------------------------------------------ */

/** Stored SWOT + provenance metadata; mockup returns the fixture (no DB). Never throws. */
export async function getSwotWithMeta(
  scopeKey: string,
): Promise<{ swot: AiSwot | null; meta: AiOutputMeta | null }> {
  if (appVariant() === "mockup") {
    const { MOCK_AI_SWOT } = await import("@/lib/mock/fixtures");
    return {
      swot: { ...MOCK_AI_SWOT },
      meta: {
        generatedAt: "2026-11-21T00:00:00Z",
        itemCount: 12,
        sources: ["gnews", "youtube", "fbads"],
        origin: "fixture",
        mode: "owner",
        provider: "fixture",
      },
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { swot: null, meta: null };
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload,updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", SWOT_KIND)
      .eq("scope_key", scopeKey)
      .maybeSingle();
    if (error || !data) return { swot: null, meta: null };
    const row = data as { payload: unknown; updated_at?: unknown };
    if (!isAiSwot(row.payload)) return { swot: null, meta: null };
    return { swot: row.payload, meta: readMeta(row.payload, row.updated_at) };
  } catch {
    return { swot: null, meta: null };
  }
}

/** Stored SWOT; mockup returns the fixture (no DB). Never throws. */
export async function getSwot(scopeKey: string): Promise<AiSwot | null> {
  return (await getSwotWithMeta(scopeKey)).swot;
}

/** Upsert the SWOT row for a scope (regeneration rewrites the same row). */
export async function saveSwot(scopeKey: string, swot: AiSwot, meta?: AiOutputMeta): Promise<void> {
  if (appVariant() === "mockup") return;
  if (!isAiSwot(swot)) throw new Error("swot invalid");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("ai_outputs")
    .upsert(
      {
        workspace_id: scope.workspaceId,
        kind: SWOT_KIND,
        scope_key: scopeKey,
        payload: meta ? { ...swot, meta } : swot,
      },
      { onConflict: "workspace_id,kind,scope_key" },
    );
  if (error) throw new Error(`swot write: ${error.message}`);
}
