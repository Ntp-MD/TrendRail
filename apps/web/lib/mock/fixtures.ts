import type { Item } from "@/lib/types";

/** Fixtures for the `/` mock route. No network, no Supabase. */
const BASE: [string, string, string, string, number, number][] = [
  [
    "Digital Marketing",
    "facebook",
    "How we get local clients in 30 days",
    "ITOPPLUS Case",
    891,
    12000,
  ],
  [
    "Digital Marketing",
    "tiktok",
    "Facebook Ads vs TikTok Ads: where to start",
    "ads.withbeam",
    642,
    8400,
  ],
  ["Digital Marketing", "facebook", "Content strategy ที่ยิงแล้วได้ลูกค้าจริง", "ITOPPLUS", 534, 6100],
  ["SEO", "youtube", "SEO สำหรับธุรกิจไทย 2026", "Nack Siwakorn", 478, 5200],
  ["SEO", "facebook", "Local SEO ทำอย่างไรให้ร้านถูกเจอ", "Local Heroes", 412, 4300],
  ["เว็บขายของ", "tiktok", "ร้านค้าออนไลน์ควรมีเว็บของตัวเองไหม", "Commerce TH", 388, 3900],
  ["เว็บขายของ", "instagram", "LINE OA กับเว็บไซต์ เลือกอะไรก่อน", "ITOPPLUS", 301, 3100],
  ["ระบบจอง", "facebook", "ระบบจองคิวที่ลด no-show ได้จริง", "Booking TH", 276, 2600],
  ["ระบบจอง", "youtube", "ทำระบบจองเองหรือใช้ SaaS ดี", "Dev Thai", 254, 2300],
  ["ธีมเว็บ", "tiktok", "ธีมเว็บแบบไหนขายของได้", "Web Theme Lab", 198, 1800],
  ["ธีมเว็บ", "facebook", "เลือกธีมเว็บให้ตรงกลุ่มลูกค้า", "Design TH", 174, 1500],
  ["ค่า LINE OA", "youtube", "ค่า LINE OA คุ้มไหมสำหรับ SME", "LINE Business TH", 152, 1300],
  [
    "Digital Marketing",
    "fbads",
    "Facebook Ads Library: แคมเปญยิงแอดหาลูกค้าท้องถิ่นใน 30 วัน",
    "Ads Library",
    465,
    9200,
  ],
  [
    "เว็บขายของ",
    "ttads",
    "TikTok Creative Center: ครีเอทีฟขายของที่มียอดวิวสูงสุดประจำสัปดาห์",
    "Creative Center",
    389,
    7600,
  ],
];

export const MOCK_ITEMS: Item[] = Array.from({ length: 67 }, (_, index) => {
  const [keyword, source, title, author, score, views] = BASE[index % BASE.length];
  const cycle = Math.floor(index / BASE.length);
  return {
    id: `mock-${index + 1}`,
    keyword,
    source,
    url: `https://example.com/mock/${index + 1}`,
    canonical_url: `https://example.com/mock/${index + 1}`,
    title: cycle ? `${title} · part ${cycle + 1}` : title,
    body: "",
    author,
    channel_url: "",
    score: score + cycle * 7,
    metric: "views",
    views: views + cycle * 50,
    published: "2026-11-01",
    created_at: "2026-11-01T00:00:00Z",
    asset: null,
    created: "",
    archived_at: "",
    deleted_at: "",
  };
});

/** Archived sample rows for the Archive view; distinct ids so keys stay stable. */
export const MOCK_ARCHIVE: Item[] = Array.from({ length: 8 }, (_, index) => {
  const base = MOCK_ITEMS[(index + 12) % MOCK_ITEMS.length];
  return {
    ...base,
    id: `mock-archived-${index + 1}`,
    archived_at: "2026-11-10T00:00:00Z",
  };
});

/** Soft-deleted sample rows for the Trash view; distinct ids so keys stay stable. */
export const MOCK_TRASH: Item[] = Array.from({ length: 3 }, (_, index) => {
  const base = MOCK_ITEMS[(index + 30) % MOCK_ITEMS.length];
  return {
    ...base,
    id: `mock-trashed-${index + 1}`,
    deleted_at: "2026-11-14T00:00:00Z",
  };
});

export const MOCK_PROFILES = [
  {
    name: "Profile 1 — ITOPPLUS",
    keywords: ["Digital Marketing", "SEO", "เว็บขายของ"],
    sources: ["facebook", "tiktok"],
  },
  { name: "Local business", keywords: ["ระบบจอง", "ธีมเว็บ"], sources: ["youtube", "facebook"] },
];

export const SOURCE_LABELS: Record<string, string> = {
  youtube: "YouTube",
  gnews: "Google News",
  tiktok: "TikTok",
  facebook: "Facebook",
  fbads: "FB Ads",
  ttads: "TikTok Ads",
  instagram: "Instagram",
  line: "LINE OA",
};

export function mockSourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

export function mockBand(score: number): string {
  if (score >= 500) return "Hot";
  if (score >= 300) return "Rising";
  return "Steady";
}

export function mockTerms(): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of MOCK_ITEMS) {
    for (const word of item.title.toLowerCase().split(/\s+/)) {
      const clean = word.replace(/[.,:;()"'[\]]/g, "");
      if (clean.length >= 4) counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
}

/** Per-source health rows for the Sources page (matches SOURCE_ROADMAP wired sources). */
export const MOCK_SOURCE_STATUS: Record<
  string,
  { ok: boolean; message: string; at: string; count: number }
> = {
  youtube: {
    ok: true,
    message: "Last run wrote 24 records.",
    at: "2026-11-16T09:00:00Z",
    count: 24,
  },
  gnews: { ok: true, message: "Last run wrote 18 records.", at: "2026-11-16T09:05:00Z", count: 18 },
  tiktok: {
    ok: true,
    message: "Last run wrote 12 records.",
    at: "2026-11-16T08:55:00Z",
    count: 12,
  },
  fbads: { ok: true, message: "Last run wrote 8 records.", at: "2026-11-16T09:10:00Z", count: 8 },
  ttads: {
    ok: false,
    message: "429 too many requests — rate limited",
    at: "2026-11-16T08:30:00Z",
    count: 0,
  },
  gdelt: {
    ok: false,
    message: "429 rate limited by provider",
    at: "2026-11-15T22:00:00Z",
    count: 0,
  },
};

/** Aggregated collector stats per source (accepted / rejected / byReason). */
export const MOCK_COLLECTOR_STATS: Record<
  string,
  { accepted: number; rejected: number; byReason: Record<string, number> }
> = {
  gnews: { accepted: 18, rejected: 3, byReason: { out_of_window: 2, spam: 1 } },
  youtube: { accepted: 24, rejected: 1, byReason: { metric_invalid: 1 } },
  tiktok: { accepted: 12, rejected: 0, byReason: {} },
  fbads: { accepted: 8, rejected: 2, byReason: { bad_url: 2 } },
};

/** Topbar/sidebar counts for the shell. */
export const MOCK_COUNTS = { items: 157, sources: 6, archive: 8, ads: 37 };

/** Recent collect jobs for Settings. */
export const MOCK_JOBS = [
  {
    id: 101,
    kind: "collect",
    status: "done",
    progress: 24,
    total: 24,
    error: null,
    created_at: "2026-11-16T09:00:00Z",
  },
  {
    id: 100,
    kind: "collect",
    status: "done",
    progress: 18,
    total: 18,
    error: null,
    created_at: "2026-11-16T09:05:00Z",
  },
  {
    id: 99,
    kind: "collect",
    status: "error",
    progress: 5,
    total: 20,
    error: "429 rate limited by provider",
    created_at: "2026-11-15T22:00:00Z",
  },
  {
    id: 98,
    kind: "fetch",
    status: "done",
    progress: 12,
    total: 12,
    error: null,
    created_at: "2026-11-15T20:00:00Z",
  },
  {
    id: 97,
    kind: "refresh_views",
    status: "done",
    progress: 30,
    total: 30,
    error: null,
    created_at: "2026-11-15T18:00:00Z",
  },
];

/** Latest item timestamp for the Freshness indicator. */
export const MOCK_LATEST_ITEM_AT = "2026-11-16T09:10:00Z";
