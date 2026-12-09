import "server-only";

import { headers } from "next/headers";

import { appVariant, isOpenAccess, openAccessHostAllowed } from "./variant-core";

export type { AppVariant } from "./variant-core";
export { appVariant, isOpenAccess, openAccessHostAllowed };

export async function isOpenAccessForRequest(): Promise<boolean> {
  if (!isOpenAccess()) return false;
  try {
    const requestHeaders = await headers();
    return openAccessHostAllowed(requestHeaders.get("host"));
  } catch {
    return false;
  }
}

export function isWritable(): boolean {
  return appVariant() === "prod";
}

export function assertWritable(): void {
  if (!isWritable()) throw new Error("Read-only deployment: writes are disabled");
}

export function dailyCompetitorChecksAvailable(): boolean {
  return (
    isWritable() &&
    process.env.VERCEL_ENV === "production" &&
    Boolean(process.env.CRON_SECRET) &&
    process.env.COMPETITOR_DAILY_CHECKS_ENABLED !== "0"
  );
}
