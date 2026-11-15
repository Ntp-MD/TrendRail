/** Client share-link expiry options; pure so the UI and tests share one source of truth. */

export const SHARE_EXPIRY_DAYS = [3, 7, 15, 30] as const;

export type ShareExpiryDays = (typeof SHARE_EXPIRY_DAYS)[number];

export function isShareExpiryDays(value: number): value is ShareExpiryDays {
  return (SHARE_EXPIRY_DAYS as readonly number[]).includes(value);
}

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
