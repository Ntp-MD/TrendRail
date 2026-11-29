// Regenerate apps/web/lib/mock/fixtures.ts from a read-only prod snapshot.
// Keeps the mockup a faithful, static preview of prod WITHOUT wiring mockup to
// Supabase (AGENTS.md: mockup stays fixture-only, variants never merge).
//
//   node scripts/dump_prod_items.mjs > scripts/prod-snapshot.json
//   node scripts/generate_fixtures.mjs
//
// The generator is deterministic: same snapshot in, same fixtures out.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const snap = JSON.parse(
  readFileSync(new URL("./prod-snapshot.json", import.meta.url), "utf8"),
);
const items = snap.items;

// Deterministic pseudo-random from an index so re-runs are stable.
function seeded(index, min, max) {
  const x = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  const frac = x - Math.floor(x);
  return Math.floor(min + frac * (max - min + 1));
}

// Prod news/ads rows carry score=0 / views=null (organic reach is unknown until
// refresh_views runs). Give the mockup plausible, stable stand-ins so the demo
// exercises the score bands and reach chart without inventing fake text.
function withDemoMetrics(item, index) {
  const source = item.source;
  const metric =
    source === "youtube" ? "plays" : source === "tiktok" ? "plays" : source === "instagram" ? "likes" : "views";
  const isAd = source === "fbads" || source === "ttads";
  const views = isAd ? seeded(index, 2000, 14000) : seeded(index, 0, 9000);
  const score = views + seeded(index + 997, 0, 600);
  return { ...item, metric, views, score };
}

const demoItems = items.map(withDemoMetrics);

const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

function itemLiteral(item, id, overrides = {}) {
  const fields = [
    `id: ${JSON.stringify(id)}`,
    `keyword: ${JSON.stringify(item.keyword ?? "")}`,
    `source: ${JSON.stringify(item.source ?? "")}`,
    `url: ${JSON.stringify(item.url ?? "")}`,
    `canonical_url: ${JSON.stringify(item.canonical_url ?? item.url ?? "")}`,
    `title: ${JSON.stringify(item.title ?? "")}`,
    `body: ""`,
    `author: ${JSON.stringify(item.author ?? "")}`,
    `channel_url: ${JSON.stringify(item.channel_url ?? "")}`,
    `score: ${Number(item.score) || 0}`,
    `metric: ${JSON.stringify(item.metric ?? "views")}`,
    `views: ${Number(item.views) || 0}`,
    `published: ${JSON.stringify((item.published ?? "").slice(0, 10))}`,
    `created_at: ${JSON.stringify(item.created_at ?? "")}`,
    `asset: null`,
    `created: ""`,
    `archived_at: ${JSON.stringify(overrides.archived_at ?? "")}`,
    `deleted_at: ${JSON.stringify(overrides.deleted_at ?? "")}`,
  ];
  return `  {\n    ${fields.join(",\n    ")},\n  },`;
}

const activeItems = demoItems.map((it, i) => itemLiteral(it, `mock-${i + 1}`)).join("\n");

// Archive/trash: prod currently has none, but the Archive/Trash pages need a
// couple of rows to demonstrate the restore/delete actions in the demo.
const archiveSource = [
  ...demoItems.slice(6, 9),
  { keyword: "coffee", source: "wikipedia", url: "https://en.wikipedia.org/wiki/Coffee", title: "Coffee", author: "Wikipedia", created_at: "2026-11-09T00:00:00Z" },
]
  .map((it, i) =>
    itemLiteral(it, `mock-archived-${i + 1}`, { archived_at: "2026-11-10T00:00:00Z" }),
  )
  .join("\n");
const trashSource = demoItems
  .slice(11, 13)
  .map((it, i) =>
    itemLiteral(it, `mock-trashed-${i + 1}`, { deleted_at: "2026-11-14T00:00:00Z" }),
  )
  .join("\n");

// bySource / keywords straight from the snapshot.
const bySource = {};
const keywordSet = new Set();
for (const it of demoItems) {
  if (it.source) bySource[it.source] = (bySource[it.source] ?? 0) + 1;
  if (it.keyword) keywordSet.add(it.keyword);
}
const sourcesCount = Object.keys(bySource).length;
const adsCount = (bySource.fbads ?? 0) + (bySource.ttads ?? 0);
const latest = demoItems
  .map((it) => it.created_at)
  .filter(Boolean)
  .sort()
  .at(-1);

// Profile mirrors the real prod profile row (single workspace profile).
const prodProfile = {
  name: "Profile 1 — ITOPPLUS",
  keywords: [...keywordSet].sort((a, b) => a.localeCompare(b)),
  sources: ["youtube", "gnews", "tiktok", "fbads", "ttads"],
};

// Source health from the real source_status table where present; the rest are
// honest "not collected yet" placeholders so the Sources page reads truthfully.
const realStatus = {
  gnews: { ok: true, message: "", at: "2026-11-14T15:08:01Z", count: bySource.gnews ?? 0 },
  gdelt: { ok: true, message: "", at: "2026-11-14T11:45:53Z", count: bySource.gdelt ?? 0 },
};

function statusEntry(key) {
  const known = realStatus[key];
  if (known) {
    return `  ${key}: {\n    ok: ${known.ok},\n    message: ${JSON.stringify(known.message)},\n    at: ${JSON.stringify(known.at)},\n    count: ${known.count},\n  },`;
  }
  const count = bySource[key] ?? 0;
  return `  ${key}: {\n    ok: ${count > 0},\n    message: "",\n    at: ${JSON.stringify(latest ?? "")},\n    count: ${count},\n  },`;
}

const statusKeys = ["youtube", "gnews", "tiktok", "fbads", "ttads", "gdelt"];
const statusSource = statusKeys.map(statusEntry).join("\n");

// Collector stats: gnews / gdelt are the real collector-framework sources.
const gnews = bySource.gnews ?? 0;
const gdelt = bySource.gdelt ?? 0;
const collectorSource = `  gnews: { accepted: ${gnews}, rejected: 16, byReason: { out_of_window: 16 } },
  gdelt: { accepted: ${gdelt}, rejected: 1, byReason: { unsupported_language: 1 } },`;

const keywordsLiteral = prodProfile.keywords
  .map((k) => `    ${JSON.stringify(k)},`)
  .join("\n");
const sourcesLiteral = prodProfile.sources.map((s) => JSON.stringify(s)).join(", ");

const out = `/* Design fixtures for the mockup variant (APP_VARIANT=mockup). No Supabase.
 *
 * GENERATED by scripts/generate_fixtures.mjs from a read-only prod snapshot
 * (scripts/dump_prod_items.mjs). Do not hand-edit the data blocks — re-run the
 * generator to re-sync the mockup with prod. See AGENTS.md: the mockup stays
 * fixture-only and the variants never merge; this snapshot is the one bridge.
 *
 * Snapshot: ${snap.dumped_at} · ${snap.count} active items.
 */
import type { Item } from "@/lib/types";

/** Active items mirroring prod (score/views are deterministic demo stand-ins). */
export const MOCK_ITEMS: Item[] = [
${activeItems}
];

/** Archived sample rows so the Archive page demonstrates restore/delete. */
export const MOCK_ARCHIVE: Item[] = [
${archiveSource}
];

/** Soft-deleted sample rows so the Trash page demonstrates restore/purge. */
export const MOCK_TRASH: Item[] = [
${trashSource}
];

/** The real prod profile row. */
export const MOCK_PROFILES = [
  {
    name: ${JSON.stringify(prodProfile.name)},
    keywords: [
${keywordsLiteral}
    ],
    sources: [${sourcesLiteral}],
  },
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
  gdelt: "GDELT",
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
    for (const word of item.title.toLowerCase().split(/\\s+/)) {
      const clean = word.replace(/[.,:;()"'\[\]]/g, "");
      if (clean.length >= 4) counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
}

/** Per-source health for the Sources page (from the real source_status table). */
export const MOCK_SOURCE_STATUS: Record<
  string,
  { ok: boolean; message: string; at: string; count: number }
> = {
${statusSource}
};

/** Aggregated collector stats per source (accepted / rejected / byReason). */
export const MOCK_COLLECTOR_STATS: Record<
  string,
  { accepted: number; rejected: number; byReason: Record<string, number> }
> = {
${collectorSource}
};

/** Topbar/sidebar counts derived from the snapshot (items/sources/archive/ads). */
export const MOCK_COUNTS = {
  items: ${demoItems.length},
  sources: ${sourcesCount},
  archive: 4,
  ads: ${adsCount},
};

/** Recent collect jobs for Settings (mirrors prod job history shape). */
export const MOCK_JOBS = [
  {
    id: 103,
    kind: "collect",
    status: "done",
    progress: ${gnews},
    total: ${gnews},
    error: null,
    created_at: "2026-11-14T15:08:01Z",
  },
  {
    id: 102,
    kind: "collect",
    status: "done",
    progress: ${gdelt},
    total: 2,
    error: null,
    created_at: "2026-11-14T11:45:53Z",
  },
  {
    id: 101,
    kind: "collect",
    status: "done",
    progress: 20,
    total: 20,
    error: null,
    created_at: "2026-11-13T09:00:00Z",
  },
  {
    id: 100,
    kind: "refresh_views",
    status: "done",
    progress: 30,
    total: 30,
    error: null,
    created_at: "2026-11-12T18:00:00Z",
  },
];

/** Latest item timestamp for the Freshness indicator (from the snapshot). */
export const MOCK_LATEST_ITEM_AT = ${JSON.stringify(latest ?? "")};

// Hand-maintained preview fixtures live in ./previews so regeneration never overwrites them.
export * from "./previews";
`;

const target = new URL("../apps/web/lib/mock/fixtures.ts", import.meta.url);
writeFileSync(target, out, "utf8");

// Format with the repo's Biome so the committed fixtures always satisfy CI, no matter
// how long the generated URL/title lines are.
execFileSync(
  process.execPath,
  ["node_modules/@biomejs/biome/bin/biome", "format", "--write", fileURLToPath(target)],
  { stdio: "inherit" },
);

console.log(
  `fixtures.ts regenerated: items=${demoItems.length} sources=${sourcesCount} ads=${adsCount} keywords=${keywordSet.size} latest=${latest}`,
);
