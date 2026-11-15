/** Pure share-link rules (expiry, state, keyword scope) shared by server + tests. */

const SHARE_EXPIRY_DAYS = [3, 7, 15, 30] as const;

function isShareExpiryDays(value: number): boolean {
  return (SHARE_EXPIRY_DAYS as readonly number[]).includes(value);
}

export type ShareLink = {
  expires_at: string;
  revoked_at: string | null;
  keyword_scope: string[];
  allow_downloads: boolean;
};

export type ShareState = "valid" | "expired" | "revoked";

export function shareState(
  share: Pick<ShareLink, "expires_at" | "revoked_at">,
  now = Date.now(),
): ShareState {
  if (share.revoked_at) return "revoked";
  const expires = Date.parse(share.expires_at);
  if (!Number.isFinite(expires) || expires <= now) return "expired";
  return "valid";
}

/** Comma/newline separated owner input -> deduped keyword list. */
export function normalizeKeywordScope(input: string): string[] {
  return [
    ...new Set(
      input
        .split(/[,;\n]/)
        .map((word) => word.trim())
        .filter(Boolean),
    ),
  ];
}

export function shareExpiryMs(days: number, now = Date.now()): string | null {
  if (!isShareExpiryDays(days)) return null;
  return new Date(now + days * 86_400_000).toISOString();
}

export function canDownloadShare(allowDownloads: boolean): boolean {
  return allowDownloads === true;
}

export function shareKeywordLabel(keywords: string[]): string {
  return keywords.length ? keywords.join(" · ") : "ทุกคีย์เวิร์ด";
}
