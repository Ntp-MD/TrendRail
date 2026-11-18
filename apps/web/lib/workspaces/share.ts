/** Client share-link expiry options; pure so the UI and tests share one source of truth. */
import { EXPIRY_DAYS, isExpiryDays, type ExpiryDays } from "./expiry";

export const SHARE_EXPIRY_DAYS = EXPIRY_DAYS;
export type ShareExpiryDays = ExpiryDays;
export const isShareExpiryDays = isExpiryDays;

export function shareExpiryLabel(days: ShareExpiryDays): string {
  return `${days} วัน`;
}

/** ISO timestamp for the DB; invalid input is rejected instead of silently defaulting. */
export function shareExpiresAt(days: number, now = Date.now()): string | null {
  if (!isShareExpiryDays(days)) return null;
  return new Date(now + days * 86_400_000).toISOString();
}

/** Print/PDF always work; CSV downloads require the sharer to enable them. */
export function canDownload(allowDownloads: boolean): boolean {
  return allowDownloads === true;
}
