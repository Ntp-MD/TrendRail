/** Pure parsing for the client summary whitelist; no server-only imports so it is testable. */

export type ClientScope = {
  name: string;
  keywords: string[];
  days: number;
};

export const CLIENT_SCOPE_DEFAULTS = { name: "TrendRail", days: 30 };

/**
 * The public client view never falls back to "all data": without an explicit keyword
 * whitelist the route renders a setup notice instead of the dashboard.
 */
export function parseClientScope(env: Record<string, string | undefined>): ClientScope | null {
  const keywords = [
    ...new Set(
      (env.LIVE_CLIENT_KEYWORDS ?? "")
        .split(",")
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    ),
  ];
  if (!keywords.length) return null;

  const parsedDays = Number(env.LIVE_CLIENT_DAYS);
  const days =
    Number.isFinite(parsedDays) && parsedDays >= 0 && parsedDays <= 365
      ? Math.round(parsedDays)
      : CLIENT_SCOPE_DEFAULTS.days;

  return {
    name: (env.LIVE_CLIENT_NAME ?? "").trim() || CLIENT_SCOPE_DEFAULTS.name,
    keywords,
    days,
  };
}
