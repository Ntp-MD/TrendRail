/**
 * Source registry for the UI.
 *
 * Two pipelines exist in the backend and must stay explicit:
 * - LEGACY_FETCH_SOURCES: the collectors behind Search Now (`backend/services/sources.py`).
 * - COLLECTOR_SOURCES: the collector framework (`backend/collectors/registry.py`), run from
 *   Settings -> Collect / the Python worker. GDELT is blocked by the provider (429) and GNews
 *   is also available through the collector framework.
 * `facebook` / `manual` exist in the items schema and imports, but have no fetch collector.
 */

/**
 * Bing's public RSS feed is wired for local development only. Production keeps the retired
 * Agent Reach entry, so the picker, saved profiles and scheduled paths see the same source
 * list they did before this feature.
 */
export const WEB_SEARCH_DEV_ONLY = process.env.NODE_ENV === "development";

export type FetchSourceKey =
  | "youtube"
  | "gnews"
  | "web"
  | "google_trends"
  | "wikipedia"
  | "tiktok"
  | "fbads"
  | "ttads";

/** How a source runs; only inline/playwright sources belong to Search Now. */
export type RunMode = "inline" | "playwright" | "collector";

/** What a user must provide before a source can appear in the picker. */
export type SetupKind = "none" | "session" | "byok";

export type FetchSource = {
  key: FetchSourceKey;
  label: string;
  detail: string;
  defaultChecked?: boolean;
  runMode: RunMode;
  setup: SetupKind;
};

export const SOURCE_LABELS: Record<string, string> = {
  youtube: "YouTube",
  gnews: "Google News",
  google_news: "Google News",
  web: "Web search",
  website: "Website",
  tiktok: "TikTok",
  facebook: "Facebook",
  fbads: "FB Ads",
  ttads: "TikTok Ads",
  google_trends: "Google Trends TH",
  wikipedia: "Wikipedia TH",
  gdelt: "GDELT",
  manual: "Manual",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** One-line explanation shown in the fetch source picker (Thai is the source copy). */
export const SOURCE_PIPELINE_NOTE = "เลือกได้เฉพาะแหล่งข่าวที่เปิดใช้งานและพร้อมค้นหา";

export type RoadmapStatus = "fetch" | "collector" | "planned" | "manual" | "removed";

/** Presentation grouping for the Sources page; the pipeline status stays separate. */
export type SourcePlatform = "social" | "news" | "ads" | "data";

/** Display order for the platform groups on the Sources page. */
export const SOURCE_PLATFORMS: { id: SourcePlatform; label: string }[] = [
  { id: "social", label: "โซเชียลและวิดีโอ" },
  { id: "news", label: "ข่าวและเทรนด์" },
  { id: "ads", label: "โฆษณา" },
  { id: "data", label: "ข้อมูลเปิดและ API" },
];

/** What a user must bring to connect a planned source themselves. */
export type SourceRequirement = "account" | "byok" | "none";

export type RoadmapSource = {
  id: string;
  name: string;
  status: RoadmapStatus;
  /** Platform family, used only to group the Sources page. */
  platform: SourcePlatform;
  note: string;
  /** Shown on the source card so users know what to prepare before it can be enabled. */
  req: SourceRequirement;
  /** Intrinsic pipeline; inline/playwright entries are Search Now fetch sources. */
  runMode: RunMode;
  /** Setup required before the worker reports a connection for this source. */
  setup: SetupKind;
  /** Picker copy; present only on Search Now fetch sources. */
  detail?: string;
  defaultChecked?: boolean;
};

/** Candidate list from docs/reference, with what is actually wired today. */
export const SOURCE_ROADMAP: RoadmapSource[] = [
  {
    id: "youtube",
    name: "YouTube search",
    status: "fetch",
    platform: "social",
    note: "Search Now · legacy scrape",
    req: "none",
    runMode: "inline",
    setup: "none",
    detail: "ค้นหาวิดีโอด้วยคำค้น",
    defaultChecked: true,
  },
  {
    id: "gnews",
    name: "Google News RSS",
    status: "fetch",
    platform: "news",
    note: "Search Now + GNews collector",
    req: "none",
    runMode: "inline",
    setup: "none",
    detail: "ค้นหาข่าวด้วยคำค้น",
  },
  {
    id: "web",
    name: "Web search",
    status: WEB_SEARCH_DEV_ONLY ? "fetch" : "removed",
    platform: "news",
    note: WEB_SEARCH_DEV_ONLY
      ? "Search Now · development only · Bing public RSS"
      : "Removed 2026-12-04: Agent Reach endpoint deleted",
    req: "none",
    runMode: WEB_SEARCH_DEV_ONLY ? "inline" : "collector",
    setup: "none",
    ...(WEB_SEARCH_DEV_ONLY ? { detail: "ค้นหาหน้าเว็บสาธารณะด้วย Bing RSS (เฉพาะโหมดพัฒนา)" } : {}),
  },
  {
    id: "tiktok",
    name: "TikTok search",
    status: "fetch",
    platform: "social",
    note: "Search Now · Playwright",
    req: "none",
    runMode: "playwright",
    setup: "session",
    detail: "ค้นหาคลิปด้วยคำค้น",
  },
  {
    id: "fbads",
    name: "Facebook Ads",
    status: "fetch",
    platform: "ads",
    note: "Search Now · Playwright",
    req: "none",
    runMode: "playwright",
    setup: "session",
    detail: "ค้นหาโฆษณาในคลังโฆษณา Facebook",
  },
  {
    id: "ttads",
    name: "TikTok Ads",
    status: "fetch",
    platform: "ads",
    note: "Search Now · Playwright",
    req: "none",
    runMode: "playwright",
    setup: "none",
    detail: "ค้นหาโฆษณาบน TikTok",
  },
  {
    id: "gdelt",
    name: "GDELT DOC API",
    status: "collector",
    platform: "news",
    note: "Collector worker · provider 429",
    req: "none",
    runMode: "collector",
    setup: "none",
  },
  {
    id: "S01",
    name: "Bluesky AppView",
    status: "planned",
    platform: "social",
    note: "Keyword discovery · API",
    req: "account",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S01b",
    name: "Bluesky Jetstream",
    status: "planned",
    platform: "social",
    note: "Needs stream processing",
    req: "account",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "google_trends",
    name: "Google Trends TH",
    status: "fetch",
    platform: "news",
    note: "Search Now + Collect · Thailand trending RSS",
    req: "none",
    runMode: "inline",
    setup: "none",
    detail: "ดูคำค้นที่กำลังมาแรงในไทย",
  },
  {
    id: "S04",
    name: "Hacker News",
    status: "removed",
    platform: "news",
    note: "Removed 2026-11-12",
    req: "none",
    runMode: "collector",
    setup: "none",
  },
  {
    id: "S05",
    name: "Mastodon",
    status: "planned",
    platform: "social",
    note: "Per-instance access",
    req: "account",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S06",
    name: "YouTube channel feeds",
    status: "planned",
    platform: "social",
    note: "Uploads, not keyword search",
    req: "none",
    runMode: "collector",
    setup: "none",
  },
  {
    id: "wikipedia",
    name: "Wikipedia TH",
    status: "fetch",
    platform: "data",
    note: "Search Now + Collect · Thai Wikipedia pageviews",
    req: "none",
    runMode: "inline",
    setup: "none",
    detail: "ดูบทความยอดนิยมบนวิกิพีเดียภาษาไทย",
  },
  {
    id: "S08",
    name: "Common Crawl",
    status: "planned",
    platform: "data",
    note: "On-demand enrichment",
    req: "byok",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S09",
    name: "data.go.th",
    status: "planned",
    platform: "data",
    note: "Per-dataset / registered API",
    req: "byok",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S10",
    name: "RSSHub (self-hosted)",
    status: "planned",
    platform: "data",
    note: "Tested routes only",
    req: "byok",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S11",
    name: "Meta Ad Library",
    status: "manual",
    platform: "ads",
    note: "Manual-first · API approval",
    req: "account",
    runMode: "collector",
    setup: "byok",
  },
  {
    id: "S12",
    name: "TikTok Creative Center",
    status: "manual",
    platform: "ads",
    note: "Research-first · no assumed API",
    req: "account",
    runMode: "collector",
    setup: "byok",
  },
];

/**
 * Search Now picker entries derived from the registry, so a capability change
 * updates the picker and the Sources page together. Callers keep the same shape.
 */
export const FETCH_SOURCES: FetchSource[] = SOURCE_ROADMAP.filter(
  (entry) => entry.runMode === "inline" || entry.runMode === "playwright",
).map((entry) => ({
  key: entry.id as FetchSourceKey,
  label: SOURCE_LABELS[entry.id] ?? entry.name,
  detail: entry.detail ?? entry.note,
  defaultChecked: entry.defaultChecked,
  runMode: entry.runMode,
  setup: entry.setup,
}));

export function isInlineSource(key: string): boolean {
  return FETCH_SOURCES.some((source) => source.key === key && source.runMode === "inline");
}

/** A saved profile runs its entire source list when dispatched to the worker. */
export function canSearchSources(keys: string[] | undefined, picker: FetchSource[]): boolean {
  return !!keys?.length && keys.every((key) => picker.some((source) => source.key === key));
}
