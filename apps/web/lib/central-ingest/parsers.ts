/**
 * Feed parsers for the central zero-auth ingestion engine: RSS 2.0, Atom,
 * Google Trends TH RSS, and Wikipedia TH daily pageviews JSON. Each parser
 * returns `ParsedSignal` rows with `canonicalUrl` (from lib/collect/dedup)
 * and a SHA-256 `content_hash` already computed; the runner enriches them
 * with the registry source fields before upserting into `raw_signals`.
 */

import { createHash } from "node:crypto";

import { canonicalUrl } from "../collect/dedup";
import type { Lane, ParsedSignal, ParserKind, SourceRegistryRow, SourceTier } from "./types";

export type ParserContext = {
  source?: Partial<SourceRegistryRow> | null;
  sourceKey?: string;
  source_key?: string;
  sourceDomain?: string;
  source_domain?: string;
  sourceTier?: number;
  source_tier?: number;
  lane?: string;
  now?: Date | string;
};

type ResolvedContext = {
  sourceKey: string;
  sourceDomain: string;
  sourceTier: SourceTier;
  lane: Lane;
  now: Date;
};

const RSS_CAP = 30;
const TRENDS_CAP = 20;
const WIKIPEDIA_CAP = 20;
const WIKI_SKIP_SLUGS = new Set(["หน้าหลัก", "Main_Page", "-"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validTier(value: unknown): SourceTier | null {
  const tier = typeof value === "number" ? value : Number(value);
  return tier === 1 || tier === 2 || tier === 3 ? tier : null;
}

function validLane(value: unknown): Lane | null {
  return value === "fast" || value === "media" || value === "global" || value === "authority"
    ? value
    : null;
}

/** Accept a registry row, a `{ source, now }` wrapper, a bare `now`, or nothing. */
function resolveContext(input?: unknown, nowArg?: unknown): ResolvedContext {
  let now: Date | null = null;
  const considerNow = (value: unknown) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) now = value;
    else if (typeof value === "string" && value && !Number.isNaN(Date.parse(value))) {
      now = new Date(value);
    }
  };
  considerNow(nowArg);

  let source: Record<string, unknown> = {};
  let direct: Record<string, unknown> = {};
  if (input instanceof Date || typeof input === "string") {
    considerNow(input);
  } else if (isRecord(input)) {
    direct = input;
    if (isRecord(input.source)) source = input.source;
    considerNow(input.now);
  }

  const pick = (camelKey: string, snakeKey: string): unknown =>
    source[snakeKey] ?? source[camelKey] ?? direct[snakeKey] ?? direct[camelKey];

  return {
    sourceKey: String(pick("sourceKey", "source_key") ?? ""),
    sourceDomain: String(pick("sourceDomain", "source_domain") ?? ""),
    sourceTier: validTier(pick("sourceTier", "source_tier")) ?? 1,
    lane: validLane(pick("lane", "lane")) ?? "fast",
    now: now ?? new Date(),
  };
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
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

/** Text content of the first `<tag>...</tag>` (namespace-prefix tolerant), CDATA unwrapped. */
function tagText(block: string, tag: string): string {
  const pattern = new RegExp(
    `<(?:[a-z0-9_-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-z0-9_-]+:)?${tag}>`,
    "i",
  );
  const inner = block.match(pattern)?.[1] ?? "";
  return decodeXml(inner).trim();
}

function cleanSnippet(raw: string): string {
  if (!raw) return "";
  return decodeXml(raw.replace(/<[^>]+>/g, " "))
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePublished(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) return null;
  return new Date(trimmed).toISOString();
}

export function contentHash(canonical: string, title: string, summary: string): string {
  return createHash("sha256").update(`${canonical}\n${title}\n${summary}`).digest("hex");
}

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function buildSignal(
  ctx: ResolvedContext,
  fields: {
    url: string;
    title: string;
    summary: string;
    publishedAt: string | null;
    metadata?: Record<string, unknown>;
  },
): ParsedSignal | null {
  const url = fields.url.trim();
  const title = fields.title.replace(/\s+/g, " ").trim();
  if (!url || !title) return null;
  const canonical = canonicalUrl(url);
  if (!canonical) return null;
  const summary = fields.summary ?? "";
  return {
    source_key: ctx.sourceKey,
    source_domain: ctx.sourceDomain || domainFromUrl(url),
    source_tier: ctx.sourceTier,
    lane: ctx.lane,
    canonical_url: canonical,
    url,
    title,
    summary,
    content_hash: contentHash(canonical, title, summary),
    published_at: fields.publishedAt,
    metadata: fields.metadata ?? {},
  };
}

function assertRss(xml: string, label: string): void {
  if (!/<rss[\s>]/i.test(xml) || !/<channel[\s>]/i.test(xml) || !/<\/rss>/i.test(xml)) {
    throw new Error(`${label}: invalid RSS response`);
  }
}

/** RSS 2.0 items (CDATA-aware), capped at 30. */
export function parseRss(
  xml: string,
  context?: ParserContext | Partial<SourceRegistryRow> | Date,
): ParsedSignal[] {
  assertRss(xml, "rss");
  const ctx = resolveContext(context);
  const signals: ParsedSignal[] = [];
  for (const block of xml.split(/<item[\s>]/i).slice(1)) {
    const title = tagText(block, "title");
    const link = tagText(block, "link");
    if (!title || !link) continue;
    const summary = cleanSnippet(tagText(block, "description")).slice(0, 2000);
    const signal = buildSignal(ctx, {
      url: decodeXml(link),
      title,
      summary,
      publishedAt: parsePublished(tagText(block, "pubDate")),
    });
    if (!signal) continue;
    signals.push(signal);
    if (signals.length >= RSS_CAP) break;
  }
  return signals;
}

/** Atom entries via `<link href="...">`, capped at 30. */
export function parseAtom(
  xml: string,
  context?: ParserContext | Partial<SourceRegistryRow> | Date,
): ParsedSignal[] {
  if (!/<feed[\s>]/i.test(xml) || !/<\/feed>/i.test(xml)) {
    throw new Error("atom: invalid Atom response");
  }
  const ctx = resolveContext(context);
  const signals: ParsedSignal[] = [];
  for (const block of xml.split(/<entry[\s>]/i).slice(1)) {
    const title = tagText(block, "title");
    if (!title) continue;
    const linkTags = [...block.matchAll(/<link\b([^>]*)>/gi)].map((match) => match[1]);
    const hrefOf = (attrs: string) => attrs.match(/href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i);
    const alternate =
      linkTags.find(
        (attrs) => /rel\s*=\s*"(?:alternate)?"/i.test(attrs) || !/rel\s*=/i.test(attrs),
      ) ?? linkTags[0];
    const hrefMatch = alternate ? hrefOf(alternate) : null;
    const link = decodeXml((hrefMatch?.[1] ?? hrefMatch?.[2] ?? "").trim());
    if (!link) continue;
    const summaryRaw = tagText(block, "summary") || tagText(block, "content");
    const signal = buildSignal(ctx, {
      url: link,
      title,
      summary: cleanSnippet(summaryRaw).slice(0, 2000),
      publishedAt: parsePublished(tagText(block, "published") || tagText(block, "updated")),
    });
    if (!signal) continue;
    signals.push(signal);
    if (signals.length >= RSS_CAP) break;
  }
  return signals;
}

/** Google Trends TH RSS: `ht:approx_traffic` + an explore URL per trend, capped at 20. */
export function parseGoogleTrendsRss(
  xml: string,
  context?: ParserContext | Partial<SourceRegistryRow> | Date,
): ParsedSignal[] {
  assertRss(xml, "google_trends_rss");
  const ctx = resolveContext(context);
  const signals: ParsedSignal[] = [];
  for (const block of xml.split(/<item[\s>]/i).slice(1)) {
    const title = tagText(block, "title");
    if (!title) continue;
    const approxTraffic = tagText(block, "approx_traffic");
    const params = new URLSearchParams({ geo: "TH", q: title });
    const signal = buildSignal(ctx, {
      url: `https://trends.google.com/trends/explore?${params.toString()}`,
      title,
      summary: approxTraffic ? `Approx. traffic: ${approxTraffic}` : "",
      publishedAt: parsePublished(tagText(block, "pubDate")),
      metadata: approxTraffic ? { approx_traffic: approxTraffic } : {},
    });
    if (!signal) continue;
    signals.push(signal);
    if (signals.length >= TRENDS_CAP) break;
  }
  return signals;
}

/** Wikipedia TH top pageviews JSON for UTC 2 days ago, capped at 20. */
export function parseWikipediaPageviews(
  body: string | unknown,
  context?: ParserContext | Partial<SourceRegistryRow> | Date,
  nowArg?: Date | string,
): ParsedSignal[] {
  const ctx = resolveContext(context, nowArg);
  let payload: unknown = body;
  if (typeof body === "string") {
    try {
      payload = JSON.parse(body);
    } catch {
      throw new Error("wikipedia_pageviews: invalid JSON response");
    }
  }
  const record = isRecord(payload) ? payload : null;
  const items = Array.isArray(record?.items) ? record.items : null;
  const first = items && isRecord(items[0]) ? items[0] : null;
  const articles = Array.isArray(first?.articles) ? first.articles : null;
  if (!articles) {
    throw new Error("wikipedia_pageviews: invalid pageviews response");
  }

  // Wikimedia publishes daily top pageviews with ~1-2 days lag: UTC 2 days ago.
  const target = new Date(
    Date.UTC(ctx.now.getUTCFullYear(), ctx.now.getUTCMonth(), ctx.now.getUTCDate() - 2),
  );
  const yyyy = String(target.getUTCFullYear());
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  const isoDay = `${yyyy}-${mm}-${dd}`;

  const signals: ParsedSignal[] = [];
  for (const entry of articles) {
    if (!isRecord(entry)) continue;
    const slug = typeof entry.article === "string" ? entry.article : "";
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
    const views =
      typeof entry.views === "number" && Number.isSafeInteger(entry.views) && entry.views >= 0
        ? entry.views
        : null;
    const rank =
      typeof entry.rank === "number" && Number.isSafeInteger(entry.rank) && entry.rank > 0
        ? entry.rank
        : null;
    const signal = buildSignal(ctx, {
      url: `https://th.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
      title,
      summary: rank ? `Wikipedia TH #${rank} (${isoDay})` : "",
      publishedAt: `${isoDay}T00:00:00.000Z`,
      metadata: { views, rank },
    });
    if (!signal) continue;
    signals.push(signal);
    if (signals.length >= WIKIPEDIA_CAP) break;
  }
  return signals;
}

/** Dispatch to the parser for a registry `parser_kind`. Throws on parse failure. */
export function parseFeed(
  parserKind: ParserKind,
  body: string,
  context?: ParserContext | Partial<SourceRegistryRow> | Date,
  nowArg?: Date | string,
): ParsedSignal[] {
  switch (parserKind) {
    case "rss":
      return parseRss(body, context);
    case "atom":
      return parseAtom(body, context);
    case "google_trends_rss":
      return parseGoogleTrendsRss(body, context);
    case "wikipedia_pageviews":
      return parseWikipediaPageviews(body, context, nowArg);
    default:
      throw new Error(`unknown parser_kind: ${String(parserKind)}`);
  }
}

export const parseRssFeed = parseRss;
export const parseAtomFeed = parseAtom;
export const parseGoogleTrends = parseGoogleTrendsRss;
export const parseWikipedia = parseWikipediaPageviews;
