import "server-only";

import { createHash } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/server";

/** Default daily per-IP budget for unauthenticated Rail guest traffic. */
export const GUEST_DAILY_QUOTA_LIMIT = 100;

/** SHA-256 hex digest of the trimmed IP string; the raw IP is never stored. */
export function hashGuestIp(ip: string): string {
  return createHash("sha256").update(ip.trim()).digest("hex");
}

/** UTC `YYYY-MM-DD` quota day for the given instant. */
export function guestQuotaDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Atomically reserve 1 guest request for `dayIso` in
 * `public.reserve_rail_guest_quota`. Returns false when the daily limit
 * for this IP hash is already reached.
 */
export async function reserveGuestQuota(
  ipHash: string,
  dayIso: string,
  limit: number = GUEST_DAILY_QUOTA_LIMIT,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("reserve_rail_guest_quota", {
    p_ip_hash: ipHash,
    p_day: dayIso,
    p_limit: limit,
  });
  if (error) throw new Error(`guest quota reserve: ${error.message}`);
  return data === true;
}
