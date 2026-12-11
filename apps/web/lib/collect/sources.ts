/**
 * stdlib Search Now collectors ported from `backend/services/sources.py`
 * (`collect_youtube`, `collect_gnews`) so they run inside a Vercel function.
 *
 * Both are stdlib-equivalent (fetch + parse, no browser), fail-soft (return an errors
 * array instead of throwing), and produce the same flat item shape the local Python
 * path writes. Playwright channels (tiktok/fbads/ttads) are intentionally NOT here —
 * they keep running on the external worker.
 */

import { isOffTopicNoiseSignal } from "../central-ingest/hygiene";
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
  if (!/<channel[\s>]/i.test(xml) || !/<\/rss>/i.test(xml))
    return { items: [], errors: ["gnews: invalid RSS response"] };
  // Google News RSS <item> blocks; parse with a regex over the channel-free item bodies.
  const itemBlocks = xml.split(/<item[\s>]/i).slice(1);
  for (const block of itemBlocks) {
    const title = decodeXml(
      block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] ?? "",
    ).trim();
    const link = (
      block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i)?.[1] ?? ""
    ).trim();
    const pub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "").trim();
    if (!title || !link) continue;
    const published = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : "";
    if (olderThan(published, cutoff)) continue;
    const rawDesc =
      block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] ?? "";
    const snippet = cleanRssSnippet(rawDesc);
    const body = (snippet && snippet !== title ? snippet : title).slice(0, 500);
    const channelMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const channelName = channelMatch ? decodeXml(channelMatch[1]).trim() : "";
    const channelUrlAttr = block.match(/<source[^>]*url="([^"]*)"/i)?.[1] ?? "";
    items.push({
      url: link,
      title,
      body,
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

function cleanRssSnippet(raw: string): string {
  if (!raw) return "";
  return decodeXml(decodeXml(raw).replace(/<[^>]+>/g, " "))
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&(amp|lt|gt|quot|apos|#39);/gi, (match, name: string) => {
      switch (name.toLowerCase()) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
        case "#39":
          return "'";
        default:
          return match;
      }
    });
}

/** Bing's public RSS endpoint. Fixed origin: the query is the only user-controlled input. */
const BING_RSS_URL = "https://www.bing.com/search";
const BING_ACCEPT_LANGUAGE = "en-US,en;q=0.9";
const WEB_ITEM_LIMIT = 10;
const WEB_QUERY_LIMIT = 256;

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home.arpa",
  ".test",
  ".invalid",
  ".example",
  ".onion",
];

/** True for a canonical IPv4 literal that is public and routable. */
function isPublicIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  const [a, b, c] = octets;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 88 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** Normalize one returned link, rejecting non-HTTP(S), credentialed and non-public hosts. */
function publicHttpUrl(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.replace(/\.$/, "").toLowerCase();
  if (!host || host.includes(":")) return null; // IPv6 literals are not used by this feed.
  if (host === "localhost" || BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return null;
  }
  if (/^[\d.]+$/.test(host)) return isPublicIpv4(host) ? parsed.toString() : null;
  if (!host.includes(".")) return null;
  return parsed.toString();
}

/**
 * Bing public RSS search, dev-only in the source registry. The feed is localized for the
 * request, so a `pubDate` that JavaScript cannot parse stays empty rather than becoming a
 * fabricated collection date. A valid feed with no items is not an upstream error.
 */
export async function collectWeb(q: string, maxAgeDays = 0): Promise<CollectResult> {
  const query = q.trim();
  if (!query) return { items: [], errors: ["web: empty keyword"] };
  if (query.length > WEB_QUERY_LIMIT) return { items: [], errors: ["web: keyword too long"] };

  const params = new URLSearchParams({
    q: query,
    format: "rss",
    count: String(WEB_ITEM_LIMIT),
  });
  let xml: string;
  try {
    xml = await httpGet(`${BING_RSS_URL}?${params.toString()}`, {
      Accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
      "Accept-Language": BING_ACCEPT_LANGUAGE,
    });
  } catch (error) {
    return { items: [], errors: [`web: ${error instanceof Error ? error.message : error}`] };
  }

  if (!/<rss[\s>]/i.test(xml) || !/<channel[\s>]/i.test(xml) || !/<\/rss>/i.test(xml)) {
    return { items: [], errors: ["web: invalid RSS response"] };
  }

  const cutoff = cutoffIso(maxAgeDays);
  const items: CollectedItem[] = [];
  const seen = new Set<string>();
  for (const block of xml.split(/<item[\s>]/i).slice(1)) {
    const title = decodeXml(
      block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] ?? "",
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 500);
    const rawLink = (
      block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i)?.[1] ?? ""
    ).trim();
    if (!title || !rawLink) continue;
    const link = publicHttpUrl(decodeXml(rawLink));
    if (!link || seen.has(link)) continue;

    const pub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "").trim();
    const published = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : "";
    if (olderThan(published, cutoff)) continue;

    const rawDescription =
      block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] ?? "";
    const parsed = new URL(link);
    seen.add(link);
    items.push({
      url: link,
      title,
      body: cleanRssSnippet(rawDescription).slice(0, 500),
      source: "web",
      keyword: q,
      author: parsed.hostname.replace(/^www\./, ""),
      channel_url: parsed.origin,
      score: 0,
      views: null,
      metric: "none",
      created: pub,
      published,
      created_at: nowIso(),
      asset: null,
    });
    if (items.length >= WEB_ITEM_LIMIT) break;
  }
  return { items, errors: [] };
}

const WIKI_SKIP_SLUGS = new Set(["หน้าหลัก", "Main_Page", "-"]);

export async function collectGoogleTrends(q: string): Promise<CollectResult> {
  const term = q.trim().toLowerCase();
  if (!term) return { items: [], errors: ["google_trends: empty keyword"] };
  let xml: string;
  try {
    xml = await httpGet("https://trends.google.com/trending/rss?geo=TH", {});
  } catch (error) {
    return {
      items: [],
      errors: [`google_trends: ${error instanceof Error ? error.message : error}`],
    };
  }
  if (!/<channel[\s>]/i.test(xml) || !/<\/rss>/i.test(xml)) {
    return { items: [], errors: ["google_trends: invalid RSS response"] };
  }
  const items: CollectedItem[] = [];
  const blocks = xml.split(/<item[\s>]/i).slice(1);
  for (const block of blocks) {
    const title = decodeXml(
      block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] ?? "",
    ).trim();
    if (!title) continue;
    if (term !== "*" && !title.toLowerCase().includes(term)) continue;
    const pub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "").trim();
    const published = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : "";
    const traffic = decodeXml(
      block.match(
        /<(?:[a-z0-9_-]+:)?approx_traffic>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?approx_traffic>/i,
      )?.[1] ?? "",
    ).trim();
    if (
      term === "*" &&
      isOffTopicNoiseSignal({
        title,
        summary: traffic ? `Approx. traffic: ${traffic}` : "",
        lane: "fast",
        sourceKey: "google_trends_th",
      })
    ) {
      continue;
    }
    const params = new URLSearchParams({ geo: "TH", q: title });
    items.push({
      url: `https://trends.google.com/trends/explore?${params.toString()}`,
      title,
      body: traffic ? `Approx. traffic: ${traffic}` : title,
      source: "google_trends",
      keyword: q,
      author: "Google Trends TH",
      channel_url: "https://trends.google.com/trending?geo=TH",
      score: 0,
      views: null,
      metric: "none",
      created: pub,
      published,
      created_at: nowIso(),
      asset: null,
    });
    if (items.length >= 20) break;
  }
  return { items, errors: [] };
}

export async function collectWikipedia(q: string): Promise<CollectResult> {
  const term = q.trim().toLowerCase();
  if (!term) return { items: [], errors: ["wikipedia: empty keyword"] };
  // Wikimedia publishes daily top pageviews with ~1–2 days lag; use UTC day 2 days ago.
  const target = new Date(Date.now() - 2 * 86_400_000);
  const yyyy = String(target.getUTCFullYear());
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  const isoDay = `${yyyy}-${mm}-${dd}`;
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/${yyyy}/${mm}/${dd}`;

  let raw: string;
  try {
    raw = await httpGet(url, {
      "User-Agent": "TrendRail/1.0 (+https://trendrail.vercel.app)",
      Accept: "application/json",
    });
  } catch (error) {
    return { items: [], errors: [`wikipedia: ${error instanceof Error ? error.message : error}`] };
  }
  let payload: {
    items?: Array<{ articles?: Array<{ article?: unknown; views?: unknown; rank?: unknown }> }>;
  };
  try {
    payload = JSON.parse(raw);
  } catch {
    return { items: [], errors: ["wikipedia: invalid JSON response"] };
  }
  const articles = payload?.items?.[0]?.articles;
  if (!Array.isArray(articles)) {
    return { items: [], errors: ["wikipedia: invalid pageviews response"] };
  }

  const items: CollectedItem[] = [];
  for (const article of articles) {
    const slug = typeof article?.article === "string" ? article.article : "";
    if (
      !slug ||
      WIKI_SKIP_SLUGS.has(slug) ||
      slug.startsWith("พิเศษ:") ||
      slug.startsWith("Special:")
    ) {
      continue;
    }
    const title = slug.replace(/_/g, " ").trim();
    if (!title) continue;
    if (term !== "*" && !title.toLowerCase().includes(term)) continue;
    const views =
      typeof article.views === "number" && Number.isSafeInteger(article.views) && article.views >= 0
        ? article.views
        : null;
    const rank =
      typeof article.rank === "number" && Number.isSafeInteger(article.rank) && article.rank > 0
        ? article.rank
        : null;
    items.push({
      url: `https://th.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
      title: title.slice(0, 500),
      body: rank ? `Wikipedia TH #${rank} (${isoDay})` : "",
      source: "wikipedia",
      keyword: q,
      author: "Wikipedia TH",
      channel_url: "https://th.wikipedia.org",
      score: views ?? 0,
      views,
      metric: views === null ? "none" : "views",
      created: isoDay,
      published: `${isoDay}T00:00:00.000Z`,
      created_at: nowIso(),
      asset: null,
    });
    if (items.length >= 20) break;
  }
  return { items, errors: [] };
}
