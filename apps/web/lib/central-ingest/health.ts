/**
 * True health check for central ingestion.
 *
 * `last_http_status` (what the feed answered) is tracked separately from
 * `last_new_item_at` (when genuinely new content last arrived): a feed can
 * answer HTTP 200 forever while publishing nothing, which must read as
 * `stale`, not `ok`. Conversely an HTTP 403 / network / timeout / parse
 * failure is `error` and must not move `last_new_item_at`.
 */

import type { HealthStatus } from "./types";

export type SourceHealthUpdate = {
  health_status: HealthStatus;
  last_http_status: number | null;
  last_checked_at: string;
  last_new_item_at: string | null;
  consecutive_failures: number;
  last_error: string | null;
  updated_at: string;
};

export type ComputeSourceHealthInput = {
  /** HTTP status seen this check, or null when no response arrived (network/timeout). */
  httpStatus?: number | null;
  lastHttpStatus?: number | null;
  /** Exact number of newly inserted rows this check (0 for 304 / no new items). */
  insertedCount?: number;
  /** Non-empty when the check failed for a non-HTTP reason (network, timeout, parse, store). */
  error?: string | Error | null;
  lastError?: string | null;
  /** Previous `last_new_item_at` from the registry row. */
  lastNewItemAt?: string | Date | null;
  /** Previous `consecutive_failures` from the registry row. */
  consecutiveFailures?: number;
  /** Hours without a new item before a 200/304 source flips to `stale` (default 24). */
  staleAfterHours?: number;
  /** Check time; injectable for tests. */
  now?: Date | string;
};

function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function errorMessage(error: string | Error | null | undefined): string | null {
  if (!error) return null;
  const text = (error instanceof Error ? error.message : String(error)).trim();
  return text || null;
}

/**
 * Pure transition from one check outcome to the next `source_registry` update.
 * HTTP >= 400, network, timeout and parse errors -> `error`, failures +1,
 * `last_new_item_at` kept. HTTP 200/304 -> failures reset, `last_new_item_at`
 * moves to now only when `insertedCount > 0`; `stale` when there is still no
 * new item within `staleAfterHours`, else `ok`.
 */
export function computeSourceHealthUpdate(input: ComputeSourceHealthInput): SourceHealthUpdate {
  const nowDate =
    input.now instanceof Date ? input.now : input.now ? new Date(input.now) : new Date();
  const checkedAt = nowDate.toISOString();
  const httpStatus = input.httpStatus ?? input.lastHttpStatus ?? null;
  const previousFailureCount = Math.max(0, Math.trunc(input.consecutiveFailures ?? 0) || 0);
  const previousNewItemAt = toIso(input.lastNewItemAt);
  const failureMessage =
    errorMessage(input.error) ??
    (input.lastError ? input.lastError.trim() || null : null) ??
    (httpStatus !== null && httpStatus >= 400 ? `HTTP ${httpStatus}` : null);
  const isHttpFailure = httpStatus !== null && httpStatus >= 400;
  const isFailure =
    failureMessage !== null ||
    isHttpFailure ||
    (httpStatus === null && input.error !== undefined && input.error !== null);

  if (isFailure) {
    // A parse/store failure can carry a 200 status: keep that status visible in
    // last_http_status while the health itself is `error`.
    return {
      health_status: "error",
      last_http_status: httpStatus,
      last_checked_at: checkedAt,
      last_new_item_at: previousNewItemAt,
      consecutive_failures: previousFailureCount + 1,
      last_error: failureMessage ?? "ingest failed",
      updated_at: checkedAt,
    };
  }

  const insertedCount = Math.max(0, Math.trunc(input.insertedCount ?? 0) || 0);
  const nextNewItemAt = insertedCount > 0 ? checkedAt : previousNewItemAt;
  const staleAfterHours = input.staleAfterHours ?? 24;
  let healthStatus: HealthStatus = "ok";
  if (nextNewItemAt === null) {
    healthStatus = "stale";
  } else if (nowDate.getTime() - Date.parse(nextNewItemAt) > staleAfterHours * 3_600_000) {
    healthStatus = "stale";
  }

  return {
    health_status: healthStatus,
    last_http_status: httpStatus,
    last_checked_at: checkedAt,
    last_new_item_at: nextNewItemAt,
    consecutive_failures: 0,
    last_error: null,
    updated_at: checkedAt,
  };
}
