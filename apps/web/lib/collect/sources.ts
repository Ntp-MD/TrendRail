/**
 * stdlib Search Now collectors ported from `backend/services/sources.py`
 * (`collect_youtube`, `collect_gnews`) so they run inside a Vercel function.
 *
 * Both are stdlib-equivalent (fetch + parse, no browser), fail-soft (return an errors
 * array instead of throwing), and produce the same flat item shape the local Python
 * path writes. Playwright channels (tiktok/fbads/ttads) are intentionally NOT here —
 * they keep running on the external worker.
 */

import { canonicalUrl } from "./dedup";
import { cutoffIso, isoDaysAgo, olderThan, parseAgeDays, parseViews } from "./window";

export type CollectedItem = {
  url: string;
  title: string;
  body: string;
  source: string;
  keyword: string;
  author: string;
  channel_url: string;
  score: number;
  views: number | null;
  metric: string;
  created: string;
  published: string;
  created_at: string;
  asset: string | null;
  canonical_url?: string;
};

export type CollectResult = { items: CollectedItem[]; errors: string[] };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const ACCEPT_LANGUAGE = "th-TH,th;q=0.9,en;q=0.8";

/** Upload-date filter param YouTube expects per freshness window. */
const YT_SP: Record<number, string> = {
  1: "EgIIAw==",
  3: "EgIIAw==",
  7: "EgIIAw==",
  15: "EgIIBA==",
  30: "EgIIBA==",
  365: "EgIIBQ==",
};

/** Google News RSS recency operator per freshness window. */
const GNEWS_WHEN: Record<number, string> = {
  1: "when:7d",
  3: "when:7d",
  7: "when:7d",
  15: "when:30d",
  30: "when:30d",
  365: "when:1y",
};

function nowIso(): string {
  return new Date().toISOString();
}

async function httpGet(url: string, headers: Record<string, string>): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": UA, ...headers },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** Pull the embedded ytInitialData JSON blob out of a YouTube results page. */
function extractInitialData(html: string): unknown | null {
  const marker = "ytInitialData";
  const start = html.indexOf(marker);
  if (start === -1) return null;
  // Python matches `ytInitialData = ({...});</script>`. Walk the balanced braces from
  // the first `{` after the marker so a changed prefix/suffix still parses.
  const braceStart = html.indexOf("{", start);
  if (braceStart === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = braceStart; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(braceStart, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Depth-first walk collecting every `videoRenderer` node. */
function walkVideoRenderers(node: unknown, out: unknown[], depth: number): void {
  if (depth > 14 || node === null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const value of node) walkVideoRenderers(value, out, depth + 1);
    return;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "videoRenderer" && value !== null && typeof value === "object") {
      out.push(value);
    } else {
      walkVideoRenderers(value, out, depth + 1);
    }
  }
}

/** Flatten a YouTube text node ({simpleText} | {runs:[{text}]}) to a string. */
function runsText(node: unknown): string {
  if (node === null || typeof node !== "object") return "";
  const record = node as Record<string, unknown>;
  if (typeof record.simpleText === "string") return record.simpleText;
  if (Array.isArray(record.runs)) {
    return record.runs.map((run) => String((run as { text?: string }).text ?? "")).join("");
  }
  return "";
}

export async function collectYoutube(q: string, maxAgeDays: number): Promise<CollectResult> {
  const cutoff = cutoffIso(maxAgeDays);
  const sp = YT_SP[maxAgeDays] ?? "";
  const params = new URLSearchParams({
    search_query: q,
    hl: "th",
  });
  if (sp) params.set("sp", sp);
  const url = `https://www.youtube.com/results?${params.toString()}`;

  let html: string;
  try {
    html = await httpGet(url, { "Accept-Language": ACCEPT_LANGUAGE });
  } catch (error) {
    return { items: [], errors: [`youtube: ${error instanceof Error ? error.message : error}`] };
  }

  const data = extractInitialData(html);
  if (data === null) {
    return { items: [], errors: ["youtube: ytInitialData not found (markup changed?)"] };
  }

  const renderers: unknown[] = [];
  walkVideoRenderers(data, renderers, 0);

  const items: CollectedItem[] = [];
  const seen = new Set<string>();
  for (const renderer of renderers) {
    const record = renderer as Record<string, unknown>;
    const vid = String(record.videoId ?? "");
    if (!vid || seen.has(vid)) continue;
    seen.add(vid);

    const title = runsText(record.title) || "Untitled";
    const owner = record.ownerText ?? record.longBylineText ?? {};
    const author = runsText(owner);
    let channelUrl = "";
    const runs = (owner as Record<string, unknown>).runs;
    if (Array.isArray(runs) && runs.length) {
      const browse = (
        runs[0] as { navigationEndpoint?: { browseEndpoint?: Record<string, string> } }
      )?.navigationEndpoint?.browseEndpoint;
      const base = browse?.canonicalBaseUrl ?? "";
      const cid = browse?.browseId ?? "";
      channelUrl = base
        ? `https://www.youtube.com${base}`
        : cid
          ? `https://www.youtube.com/channel/${cid}`
          : "";
    }
    const body = runsText(record.descriptionSnippet).slice(0, 500);
    const pubText = runsText(record.publishedTimeText).trim();
    const age = parseAgeDays(pubText);
    const published = age !== null ? isoDaysAgo(age) : "";
    if (olderThan(published, cutoff)) continue;
    const views = parseViews(runsText(record.viewCountText));
    items.push({
      url: `https://www.youtube.com/watch?v=${vid}`,
      title,
      body,
      source: "youtube",
      keyword: q,
      author,
      channel_url: channelUrl,
      score: views,
      views,
      metric: "views",
      created: pubText,
      published,
      created_at: nowIso(),
      asset: `assets/${vid}.jpg`,
    });
    if (items.length >= 12) break;
  }
  return { items, errors: [] };
}

export async function collectGnews(q: string, maxAgeDays: number): Promise<CollectResult> {
  const cutoff = cutoffIso(maxAgeDays);
  const when = GNEWS_WHEN[maxAgeDays] ?? "";
  const query = `${q} ${when}`.trim();
  const params = new URLSearchParams({
    q: query,
    hl: "th",
    gl: "TH",
    ceid: "TH:th",
  });
  const url = `https://news.google.com/rss/search?${params.toString()}`;

  let xml: string;
  try {
    xml = await httpGet(url, {});
  } catch (error) {
    return { items: [], errors: [`gnews: ${error instanceof Error ? error.message : error}`] };
  }

  const items: CollectedItem[] = [];
  // Google News RSS <item> blocks; parse with a regex over the channel-free item bodies.
  const itemBlocks = xml.split(/<item[\s>]/i).slice(1);
  for (const block of itemBlocks) {
    const title = (
      block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] ?? ""
    ).trim();
    const link = (
      block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i)?.[1] ?? ""
    ).trim();
    const pub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "").trim();
    if (!title || !link) continue;
    const published = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : "";
    if (olderThan(published, cutoff)) continue;
    const channelMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const channelName = channelMatch ? channelMatch[1].trim() : "";
    const channelUrlAttr = block.match(/<source[^>]*url="([^"]*)"/i)?.[1] ?? "";
    items.push({
      url: link,
      title,
      body: title.slice(0, 500),
      source: "gnews",
      keyword: q,
      author: channelName || "google-news",
      channel_url: channelUrlAttr,
      score: 0,
      views: null,
      metric: "none",
      created: pub,
      published,
      created_at: nowIso(),
      asset: null,
    });
    if (items.length >= 10) break;
  }
  void canonicalUrl; // canonicalization happens in merge, matching the Python path
  return { items, errors: [] };
}
