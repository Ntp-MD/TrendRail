import "server-only";

/**
 * Server-only weekly forecast shared by cron and the forecast card. One
 * forecast per trusted workspace and Bangkok week lives in
 * `weekly_forecasts`: row columns hold days, time, and AI usage; the JSON
 * payload holds only the bilingual recommendation. `workspaceId` is the
 * trusted caller scope, never client-supplied data, and every query/write
 * is scoped to it and the week. Failures surface only as `unavailable`.
 */

import { callServerLlm } from "@/lib/ai/adapters/server";
import { refundBucketQuota, reserveBucketQuota } from "@/lib/ai/quota";
import { supabaseAdmin } from "@/lib/supabase/server";

import { type ThaiMarketingDay, type ThaiMarketingWeek, thaiMarketingWeek } from "./thai-calendar";
import {
  boundedModelMeta,
  buildFallbackRecommendation,
  buildWeeklyForecastPrompt,
  hasSecretLike,
  parseStoredWeeklyRecommendation,
  parseWeeklyRecommendation,
  type SafeWeeklyProfile,
  sanitizeWeeklyProfile,
  sourcesForDays,
  validateCalendarDays,
  type WeeklyRecommendation,
} from "./weekly-synthesis";

export type WeeklyForecastReady = {
  status: "ready";
  weekStartDate: string;
  weekEndDate: string;
  days: ThaiMarketingDay[];
  sources: string[];
  recommendationTh: string;
  recommendationEn: string;
  usedLlm: boolean;
  generatedAt: string;
};

export type WeeklyForecastUnavailable = { status: "unavailable" };
export type WeeklyForecastResult = WeeklyForecastReady | WeeklyForecastUnavailable;

const QUOTA_BUCKET = "cron" as const;
const STALE_CLAIM_MS = 2 * 60_000;
const LLM_TIMEOUT_MS = 10_000;
const ROW_COLUMNS =
  "status,calendar_days,payload,used_llm,llm_provider,llm_model,claimed_at,generated_at";

type ForecastRow = {
  status?: unknown;
  calendar_days?: unknown;
  payload?: unknown;
  used_llm?: unknown;
  llm_provider?: unknown;
  llm_model?: unknown;
  claimed_at?: unknown;
  generated_at?: unknown;
};

type RowRead =
  | { kind: "ready"; result: WeeklyForecastReady }
  | { kind: "pending"; row: ForecastRow }
  | { kind: "missing" }
  | { kind: "error" };

const UNAVAILABLE: WeeklyForecastUnavailable = { status: "unavailable" };

function readyResult(input: {
  week: ThaiMarketingWeek;
  days: ThaiMarketingDay[];
  recommendation: WeeklyRecommendation;
  usedLlm: boolean;
  generatedAt: string;
}): WeeklyForecastReady {
  return {
    status: "ready",
    weekStartDate: input.week.weekStartDate,
    weekEndDate: input.week.weekEndDate,
    days: input.days,
    sources: sourcesForDays(input.days),
    recommendationTh: input.recommendation.recommendationTh,
    recommendationEn: input.recommendation.recommendationEn,
    usedLlm: input.usedLlm,
    generatedAt: input.generatedAt,
  };
}

/** Ready row → result from its columns: days, time, and AI usage live there. */
function readyFromRow(row: ForecastRow, week: ThaiMarketingWeek): WeeklyForecastReady | null {
  const recommendation = parseStoredWeeklyRecommendation(row.payload);
  const days = validateCalendarDays(
    row.calendar_days,
    week.days.map((day) => day.date),
  );
  const generatedAt =
    typeof row.generated_at === "string" && Number.isFinite(Date.parse(row.generated_at))
      ? row.generated_at
      : null;
  if (!recommendation || !days || !generatedAt || typeof row.used_llm !== "boolean") return null;
  const hasMeta = boundedModelMeta(row.llm_provider, row.llm_model) !== null;
  if (row.used_llm ? !hasMeta : row.llm_provider != null || row.llm_model != null) return null;
  return readyResult({ week, days, recommendation, usedLlm: row.used_llm, generatedAt });
}

async function readForecastRow(
  client: ReturnType<typeof supabaseAdmin>,
  workspaceId: string,
  week: ThaiMarketingWeek,
): Promise<RowRead> {
  try {
    const { data, error } = await client
      .from("weekly_forecasts")
      .select(ROW_COLUMNS)
      .eq("workspace_id", workspaceId)
      .eq("week_start_date", week.weekStartDate)
      .maybeSingle();
    if (error) return { kind: "error" };
    if (!data) return { kind: "missing" };
    const row = data as ForecastRow;
    if (row.status === "pending") return { kind: "pending", row };
    if (row.status !== "ready") return { kind: "error" };
    const result = readyFromRow(row, week);
    return result ? { kind: "ready", result } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

/** Claim-bound compare-and-set: only our exact pending claim can become ready. */
async function finalizeForecast(
  client: ReturnType<typeof supabaseAdmin>,
  input: {
    workspaceId: string;
    week: ThaiMarketingWeek;
    claimedAt: string;
    recommendation: WeeklyRecommendation;
    usedLlm: boolean;
    provider: string | null;
    model: string | null;
    generatedAt: string;
  },
): Promise<boolean> {
  try {
    const { data, error } = await client
      .from("weekly_forecasts")
      .update({
        status: "ready",
        payload: input.recommendation,
        used_llm: input.usedLlm,
        llm_provider: input.usedLlm ? input.provider : null,
        llm_model: input.usedLlm ? input.model : null,
        generated_at: input.generatedAt,
      })
      .eq("workspace_id", input.workspaceId)
      .eq("week_start_date", input.week.weekStartDate)
      .eq("status", "pending")
      .eq("claimed_at", input.claimedAt)
      .select("id")
      .maybeSingle();
    return !error && Boolean(data);
  } catch {
    return false;
  }
}

/** Winner-only profile evidence; read errors and unsafe fields block the model. */
async function readSafeProfile(
  client: ReturnType<typeof supabaseAdmin>,
  workspaceId: string,
): Promise<{ profile: SafeWeeklyProfile | null; blocked: boolean }> {
  try {
    const { data, error } = await client
      .from("ai_outputs")
      .select("payload")
      .eq("workspace_id", workspaceId)
      .eq("kind", "profile")
      .eq("scope_key", "default")
      .maybeSingle();
    if (error) return { profile: null, blocked: true };
    if (!data) return { profile: null, blocked: false };
    const sanitized = sanitizeWeeklyProfile((data as { payload?: unknown }).payload);
    return sanitized.unsafe
      ? { profile: null, blocked: true }
      : { profile: sanitized.profile, blocked: false };
  } catch {
    return { profile: null, blocked: true };
  }
}

/**
 * Cached forecast for the Bangkok week containing `now`, generated exactly
 * once by the claim winner. Fresh pending claims report `unavailable`;
 * stale claims (≥2 minutes) finalize with the fallback and never call AI.
 */
export async function getOrCreateWeeklyForecast(
  workspaceId: string,
  now?: Date,
): Promise<WeeklyForecastResult> {
  const trustedWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  const nowDate = now ?? new Date();
  if (!trustedWorkspaceId || !(nowDate instanceof Date) || Number.isNaN(nowDate.getTime())) {
    return UNAVAILABLE;
  }
  let week: ThaiMarketingWeek;
  try {
    week = thaiMarketingWeek(nowDate);
  } catch {
    return UNAVAILABLE;
  }
  const nowIso = nowDate.toISOString();
  let client: ReturnType<typeof supabaseAdmin>;
  try {
    client = supabaseAdmin();
  } catch {
    return UNAVAILABLE;
  }

  const existing = await readForecastRow(client, trustedWorkspaceId, week);
  if (existing.kind === "ready") return existing.result;
  if (existing.kind === "error") return UNAVAILABLE;

  if (existing.kind === "pending") {
    const claimedAt = String(existing.row.claimed_at ?? "");
    const claimedMs = Date.parse(claimedAt);
    if (!Number.isFinite(claimedMs) || nowDate.getTime() - claimedMs < STALE_CLAIM_MS) {
      return UNAVAILABLE;
    }
    const days = validateCalendarDays(
      existing.row.calendar_days,
      week.days.map((day) => day.date),
    );
    if (!days) return UNAVAILABLE;
    const recommendation = buildFallbackRecommendation(days);
    const finalized = await finalizeForecast(client, {
      workspaceId: trustedWorkspaceId,
      week,
      claimedAt,
      recommendation,
      usedLlm: false,
      provider: null,
      model: null,
      generatedAt: nowIso,
    });
    return finalized
      ? readyResult({ week, days, recommendation, usedLlm: false, generatedAt: nowIso })
      : UNAVAILABLE;
  }

  // Miss: claim the week. Only a successful insert becomes the generator.
  let claimTimestamp = nowIso;
  try {
    const { data, error } = await client
      .from("weekly_forecasts")
      .insert({
        workspace_id: trustedWorkspaceId,
        week_start_date: week.weekStartDate,
        status: "pending",
        calendar_days: week.days,
        payload: null,
        used_llm: false,
        llm_provider: null,
        llm_model: null,
        claimed_at: nowIso,
        generated_at: null,
      })
      .select("id,claimed_at")
      .maybeSingle();
    if (error) {
      if (error.code !== "23505") return UNAVAILABLE;
      const readback = await readForecastRow(client, trustedWorkspaceId, week);
      return readback.kind === "ready" ? readback.result : UNAVAILABLE;
    }
    if (!data) return UNAVAILABLE;
    const returnedClaim = (data as { claimed_at?: unknown }).claimed_at;
    if (typeof returnedClaim === "string" && returnedClaim) claimTimestamp = returnedClaim;
  } catch {
    return UNAVAILABLE;
  }

  // Winner: one try path — safe profile, cron quota, then the model. Any
  // failure leaves the deterministic fallback as the outcome.
  let reserved = false;
  let recommendation: WeeklyRecommendation = buildFallbackRecommendation(week.days);
  let usedLlm = false;
  let provider: string | null = null;
  let model: string | null = null;
  try {
    const { profile, blocked } = await readSafeProfile(client, trustedWorkspaceId);
    if (!blocked) {
      const reservation = await reserveBucketQuota(QUOTA_BUCKET, trustedWorkspaceId, nowDate);
      reserved = Boolean(reservation?.allowed);
      if (reserved) {
        const prompt = buildWeeklyForecastPrompt({ week, profile });
        if (hasSecretLike(prompt) || (profile && hasSecretLike(profile))) {
          throw new Error("unsafe evidence");
        }
        const llm = await callServerLlm(prompt, {
          temperature: 0.2,
          maxOutputTokens: 600,
          timeoutMs: LLM_TIMEOUT_MS,
        });
        if (!llm.ok) throw new Error("model failed");
        const parsed = parseWeeklyRecommendation(llm.text);
        const meta = boundedModelMeta(llm.provider, llm.model);
        if (!parsed || !meta || hasSecretLike(llm.text)) throw new Error("invalid model output");
        recommendation = parsed;
        usedLlm = true;
        provider = meta.provider;
        model = meta.model;
      }
    }
  } catch {
    // Fallback outcome stands; the single refund decision below settles quota.
  }

  const finalized = await finalizeForecast(client, {
    workspaceId: trustedWorkspaceId,
    week,
    claimedAt: claimTimestamp,
    recommendation,
    usedLlm,
    provider,
    model,
    generatedAt: nowIso,
  });
  // Refund unless a reserved run was actually saved as the AI result.
  if (reserved && !(finalized && usedLlm)) {
    try {
      await refundBucketQuota(QUOTA_BUCKET, trustedWorkspaceId, nowDate);
    } catch {
      // Refund errors never leak or break the result.
    }
  }
  return finalized
    ? readyResult({ week, days: week.days, recommendation, usedLlm, generatedAt: nowIso })
    : UNAVAILABLE;
}
