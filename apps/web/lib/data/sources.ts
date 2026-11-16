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

export type RoadmapStatus = "fetch" | "collector" | "planned" | "manual" | "removed";

/** What a user must bring to connect a planned source themselves. */
export type SourceRequirement = "account" | "byok" | "none";

export type RoadmapSource = {
  id: string;
  name: string;
  status: RoadmapStatus;
  note: string;
  /** Shown on the source card so users know what to prepare before it can be enabled. */
  req: SourceRequirement;
};

/** Candidate list from docs/reference, with what is actually wired today. */
export const SOURCE_ROADMAP: RoadmapSource[] = [
  {
    id: "youtube",
    name: "YouTube search",
    status: "fetch",
    note: "Search Now · legacy scrape",
    req: "none",
  },
  {
    id: "gnews",
    name: "Google News RSS",
    status: "fetch",
    note: "Search Now + GNews collector",
    req: "none",
  },
  {
    id: "tiktok",
    name: "TikTok search",
    status: "fetch",
    note: "Search Now · Playwright",
    req: "none",
  },
  {
    id: "fbads",
    name: "Facebook Ads",
    status: "fetch",
    note: "Search Now · Playwright",
    req: "none",
  },
  {
    id: "ttads",
    name: "TikTok Ads",
    status: "fetch",
    note: "Search Now · Playwright",
    req: "none",
  },
  {
    id: "gdelt",
    name: "GDELT DOC API",
    status: "collector",
    note: "Collector worker · provider 429",
    req: "none",
  },
  {
    id: "S01",
    name: "Bluesky AppView",
    status: "planned",
    note: "Keyword discovery · API",
    req: "account",
  },
  {
    id: "S01b",
    name: "Bluesky Jetstream",
    status: "planned",
    note: "Needs stream processing",
    req: "account",
  },
  {
    id: "S03",
    name: "Google Trends TH",
    status: "planned",
    note: "Rising queries · RSS/CSV",
    req: "byok",
  },
  { id: "S04", name: "Hacker News", status: "removed", note: "Removed 2026-11-12", req: "none" },
  { id: "S05", name: "Mastodon", status: "planned", note: "Per-instance access", req: "account" },
  {
    id: "S06",
    name: "YouTube channel feeds",
    status: "planned",
    note: "Uploads, not keyword search",
    req: "none",
  },
  {
    id: "S07",
    name: "Wikimedia Analytics",
    status: "planned",
    note: "Interest signal · rate-limited",
    req: "byok",
  },
  { id: "S08", name: "Common Crawl", status: "planned", note: "On-demand enrichment", req: "byok" },
  {
    id: "S09",
    name: "data.go.th",
    status: "planned",
    note: "Per-dataset / registered API",
    req: "byok",
  },
  {
    id: "S10",
    name: "RSSHub (self-hosted)",
    status: "planned",
    note: "Tested routes only",
    req: "byok",
  },
  {
    id: "S11",
    name: "Meta Ad Library",
    status: "manual",
    note: "Manual-first · API approval",
    req: "account",
  },
  {
    id: "S12",
    name: "TikTok Creative Center",
    status: "manual",
    note: "Research-first · no assumed API",
    req: "account",
  },
];
