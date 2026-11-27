import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { requireActorId } from "@/lib/workspaces/scoped";

/** Default monthly per-user free-trial LLM budget for Owner mode. */
export const AI_QUOTA_LIMIT = 20;

export function monthlyTrialLimit(): number {
  const raw = Number(process.env.AI_MONTHLY_TRIAL_LIMIT);
  if (Number.isInteger(raw) && raw >= 1 && raw <= 1000) return raw;
  return AI_QUOTA_LIMIT;
}

export type QuotaStatus = {
  used: number;
  limit: number;
  remaining: number;
  period: string;
  scope: "user_monthly";
};

export type QuotaReservation = QuotaStatus & {
  allowed: boolean;
  actorId?: string;
};

/** UTC year-month key (`YYYY-MM`) for monthly per-user quota tracking. */
export function usagePeriodKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

function buildStatus(used: number, period: string, limit = monthlyTrialLimit()): QuotaStatus {
  const clamped = Math.max(0, used);
  return {
    used: clamped,
    limit,
    remaining: Math.max(0, limit - clamped),
    period,
    scope: "user_monthly",
  };
}

/** Current month's usage for the signed-in user; mockup skips DB and reports a full trial budget. */
export async function readQuota(date: Date = new Date()): Promise<QuotaStatus> {
  const period = usagePeriodKey(date);
  const limit = monthlyTrialLimit();
  if (appVariant() === "mockup") return buildStatus(0, period, limit);

  const actorId = await requireActorId();
  const { data, error } = await supabaseAdmin()
    .from("ai_user_monthly_usage")
    .select("used")
    .eq("user_id", actorId)
    .eq("period_key", period)
    .maybeSingle();
  if (error) throw new Error(`usage read: ${error.message}`);
  const used = Number((data as { used?: unknown } | null)?.used) || 0;
  return buildStatus(used, period, limit);
}

/**
 * Atomically reserve 1 run in `public.reserve_ai_monthly_quota` for the signed-in user
 * BEFORE calling the Owner Gemini provider. Mockup skips DB.
 */
export async function reserveQuota(date: Date = new Date()): Promise<QuotaReservation> {
  const period = usagePeriodKey(date);
  const limit = monthlyTrialLimit();
  if (appVariant() === "mockup") {
    return { allowed: true, ...buildStatus(0, period, limit) };
  }

  const actorId = await requireActorId();
  const { data, error } = await supabaseAdmin().rpc("reserve_ai_monthly_quota", {
    p_user: actorId,
    p_period: period,
    p_limit: limit,
  });
  if (error) throw new Error(`usage reserve: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed?: boolean; used?: number; limit_count?: number; remaining?: number }
    | undefined;
  if (!row || typeof row.allowed !== "boolean") {
    throw new Error("usage reserve returned invalid payload");
  }
  const effectiveLimit = Number(row.limit_count) > 0 ? Number(row.limit_count) : limit;
  const used = Math.max(0, Number(row.used) || 0);
  const remaining = Math.max(0, Number(row.remaining) || 0);
  return {
    allowed: row.allowed,
    used,
    limit: effectiveLimit,
    remaining,
    period,
    scope: "user_monthly",
    actorId,
  };
}

/**
 * Refund 1 reserved run atomically when an Owner Gemini call fails or falls back locally.
 */
export async function refundQuota(period: string = usagePeriodKey()): Promise<QuotaStatus> {
  const limit = monthlyTrialLimit();
  if (appVariant() === "mockup") return buildStatus(0, period, limit);

  const actorId = await requireActorId();
  const { data, error } = await supabaseAdmin().rpc("refund_ai_monthly_quota", {
    p_user: actorId,
    p_period: period,
  });
  if (error) throw new Error(`usage refund: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { used?: number } | undefined;
  const used = Math.max(0, Number(row?.used) || 0);
  return buildStatus(used, period, limit);
}
