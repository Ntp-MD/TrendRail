/**
 * Source registry for the UI.
 *
 * Two pipelines exist in the backend and must stay explicit:
 * - LEGACY_FETCH_SOURCES: the five collectors behind Search Now (`backend/services/sources.py`).
 * - COLLECTOR_SOURCES: the collector framework (`backend/collectors/registry.py`), run from
 *   Settings -> Collect / the Python worker. GDELT is blocked by the provider (429) and GNews
 *   is also available through the collector framework.
 * `facebook` / `manual` exist in the items schema and imports, but have no fetch collector.
 */

export type FetchSourceKey = "youtube" | "gnews" | "tiktok" | "fbads" | "ttads";

export type FetchSource = {
  key: FetchSourceKey;
  label: string;
  detail: string;
  defaultChecked?: boolean;
};

export const FETCH_SOURCES: FetchSource[] = [
  {
    key: "youtube",
    label: "YouTube",
    detail: "youtube.com/results · stdlib scrape",
    defaultChecked: true,
  },
  { key: "gnews", label: "Google News", detail: "news.google.com/rss · RSS" },
  { key: "tiktok", label: "TikTok", detail: "tiktok.com/search · Playwright" },
  { key: "fbads", label: "FB Ads", detail: "facebook.com/ads/library · Playwright" },
  { key: "ttads", label: "TikTok Ads", detail: "ads.tiktok.com/creativecenter · Playwright" },
];

export const SOURCE_LABELS: Record<string, string> = {
  youtube: "YouTube",
  gnews: "Google News",
  tiktok: "TikTok",
  facebook: "Facebook",
  fbads: "FB Ads",
  ttads: "TikTok Ads",
  gdelt: "GDELT",
  manual: "Manual",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** One-line explanation shown in the fetch source picker. */
export const SOURCE_PIPELINE_NOTE =
  "Search Now uses the 5 legacy fetch channels. GDELT / GNews collectors run from Settings → Collect.";
