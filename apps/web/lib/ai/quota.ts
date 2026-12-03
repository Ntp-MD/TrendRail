import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import {
  type AiQuotaBucket,
  DEFAULT_CHAT_MONTHLY_LIMIT,
  DEFAULT_CRON_MONTHLY_LIMIT,
} from "@/lib/lead/contracts";
import { activeWorkspaceId, requireActorId } from "@/lib/workspaces/scoped";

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

/* ------------------------------------------------------------------ */
/* Split workspace AI quotas (chat vs cron)                           */
/* ------------------------------------------------------------------ */

function boundedLimit(rawValue: string | undefined, fallback: number): number {
  const parsed = Number(rawValue);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 5000) return parsed;
  return fallback;
}

export function chatMonthlyLimit(): number {
  return boundedLimit(process.env.AI_CHAT_MONTHLY_LIMIT, DEFAULT_CHAT_MONTHLY_LIMIT);
}

export function cronMonthlyLimit(): number {
  return boundedLimit(process.env.AI_CRON_MONTHLY_LIMIT, DEFAULT_CRON_MONTHLY_LIMIT);
}

export function bucketMonthlyLimit(bucket: AiQuotaBucket): number {
  return bucket === "cron" ? cronMonthlyLimit() : chatMonthlyLimit();
}

export type BucketQuotaStatus = {
  bucket: AiQuotaBucket;
  used: number;
  limit: number;
  remaining: number;
  period: string;
  scope: "workspace_monthly";
  workspaceId: string;
};

export type BucketQuotaReservation = BucketQuotaStatus & {
  allowed: boolean;
};

function buildBucketStatus(
  bucket: AiQuotaBucket,
  workspaceId: string,
  used: number,
  period: string,
  limit = bucketMonthlyLimit(bucket),
): BucketQuotaStatus {
  const clamped = Math.max(0, used);
  return {
    bucket,
    used: clamped,
    limit,
    remaining: Math.max(0, limit - clamped),
    period,
    scope: "workspace_monthly",
    workspaceId,
  };
}

/** Read monthly bucket usage (chat or cron) for a workspace; safe if table is not yet migrated. */
export async function readBucketQuota(
  bucket: AiQuotaBucket,
  workspaceId?: string,
  date: Date = new Date(),
): Promise<BucketQuotaStatus> {
  const period = usagePeriodKey(date);
  const limit = bucketMonthlyLimit(bucket);
  if (appVariant() === "mockup") return buildBucketStatus(bucket, "mockup", 0, period, limit);

  const targetWs = workspaceId?.trim() || (await activeWorkspaceId());
  if (!targetWs) throw new Error("workspace context missing");

  const { data, error } = await supabaseAdmin()
    .from("ai_workspace_bucket_usage")
    .select("used")
    .eq("workspace_id", targetWs)
    .eq("bucket", bucket)
    .eq("period_key", period)
    .maybeSingle();

  if (error) {
    const msg = error.message.toLowerCase();
    if (error.code === "42P01" || error.code === "PGRST205" || msg.includes("does not exist")) {
      return buildBucketStatus(bucket, targetWs, 0, period, limit);
    }
    throw new Error(`bucket quota read: ${error.message}`);
  }
  const used = Number((data as { used?: unknown } | null)?.used) || 0;
  return buildBucketStatus(bucket, targetWs, used, period, limit);
}

/** Atomically reserve 1 run in public.reserve_workspace_ai_quota (fail-closed on missing workspace). */
export async function reserveBucketQuota(
  bucket: AiQuotaBucket,
  workspaceId?: string,
  date: Date = new Date(),
): Promise<BucketQuotaReservation> {
  const period = usagePeriodKey(date);
  const limit = bucketMonthlyLimit(bucket);
  if (appVariant() === "mockup") {
    return { allowed: true, ...buildBucketStatus(bucket, "mockup", 0, period, limit) };
  }

  const targetWs = workspaceId?.trim() || (await activeWorkspaceId());
  if (!targetWs) throw new Error("workspace context missing");

  const { data, error } = await supabaseAdmin().rpc("reserve_workspace_ai_quota", {
    p_workspace: targetWs,
    p_bucket: bucket,
    p_period: period,
    p_limit: limit,
  });
  if (error) throw new Error(`bucket quota reserve: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed?: boolean; used?: number; limit_count?: number; remaining?: number }
    | undefined;
  if (!row || typeof row.allowed !== "boolean") {
    throw new Error("bucket quota reserve returned invalid payload");
  }
  const effectiveLimit = Number(row.limit_count) > 0 ? Number(row.limit_count) : limit;
  const used = Math.max(0, Number(row.used) || 0);
  const remaining = Math.max(0, Number(row.remaining) || 0);
  return {
    allowed: row.allowed,
    bucket,
    used,
    limit: effectiveLimit,
    remaining,
    period,
    scope: "workspace_monthly",
    workspaceId: targetWs,
  };
}

/** Refund 1 reserved run in public.refund_workspace_ai_quota when a call fails. */
export async function refundBucketQuota(
  bucket: AiQuotaBucket,
  workspaceId?: string,
  date: Date = new Date(),
): Promise<BucketQuotaStatus> {
  const period = usagePeriodKey(date);
  const limit = bucketMonthlyLimit(bucket);
  if (appVariant() === "mockup") return buildBucketStatus(bucket, "mockup", 0, period, limit);

  const targetWs = workspaceId?.trim() || (await activeWorkspaceId());
  if (!targetWs) throw new Error("workspace context missing");

  const { data, error } = await supabaseAdmin().rpc("refund_workspace_ai_quota", {
    p_workspace: targetWs,
    p_bucket: bucket,
    p_period: period,
  });
  if (error) throw new Error(`bucket quota refund: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { used?: number } | undefined;
  const used = Math.max(0, Number(row?.used) || 0);
  return buildBucketStatus(bucket, targetWs, used, period, limit);
}
