/**
 * Fetch-window + view-count helpers ported from `backend/services/window.py` and
 * `services/sources.py:parse_views` so the Vercel collector filters and scores exactly
 * like the local Python path.
 */

/** Relative-age units -> days. Thai and English labels, matched by prefix. */
const AGE_UNITS: Record<string, number> = {
  second: 0,
  sec: 0,
  minute: 0,
  min: 0,
  hour: 0,
  hr: 0,
  day: 1,
  week: 7,
  month: 30,
  year: 365,
  "วินาที": 0,
  "วิ": 0,
  "นาที": 0,
  "ชั่วโมง": 0,
  "ชม": 0,
  "วัน": 1,
  "สัปดาห์": 7,
  "เดือน": 30,
  "ปี": 365,
};

/** "2 days ago" / "3 สัปดาห์ที่แล้ว" -> 21 days. null when unparseable. */
export function parseAgeDays(text: string): number | null {
  if (!text) return null;
  const match = /(\d+)\s*([A-Za-z\u0E00-\u0E7F]+)/.exec(text.toLowerCase());
  if (!match) return null;
  const count = Number(match[1]);
  const unit = match[2];
  for (const [key, days] of Object.entries(AGE_UNITS)) {
    if (unit.startsWith(key)) return count * days;
  }
  return null;
}

export function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function cutoffIso(maxAgeDays: number): string | null {
  if (maxAgeDays <= 0) return null;
  return isoDaysAgo(maxAgeDays);
}

/** True only when both timestamps exist and published < cutoff. */
export function olderThan(published: string, cutoff: string | null): boolean {
  if (!cutoff || !published) return false;
  const publishedTime = Date.parse(published);
  const cutoffTime = Date.parse(cutoff);
  if (Number.isNaN(publishedTime) || Number.isNaN(cutoffTime)) return false;
  return publishedTime < cutoffTime;
}

/**
 * Parse a view-count string into a number. Handles Thai ("การดู 109,674 ครั้ง"),
 * English ("1,234 views" / "no views"), and K/M/B suffixes.
 */
export function parseViews(text: string): number {
  let t = (text ?? "").replace(/,/g, "").trim().toLowerCase();
  if (t.startsWith("no views")) return 0;
  t = t.replace(/^\s*การ\s*ดู\s*/, "");
  t = t.replace(/\s*(ครั้ง|views?|viewers?)\s*$/, "").trim();
  const match = /^([\d.]+)\s*([kmb]?)/.exec(t);
  if (!match) return 0;
  const mult: Record<string, number> = { k: 1_000, m: 1_000_000, b: 1_000_000_000 };
  const value = Number.parseFloat(match[1]) * (mult[match[2]] ?? 1);
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}
