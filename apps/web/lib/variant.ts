import "server-only";

import { appVariant, isOpenAccess } from "./variant-core";

export type { AppVariant } from "./variant-core";
export { appVariant, isOpenAccess };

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
