/**
 * Phase 3.2 — Consumer pain-point pipeline.
 *
 * Fetches Google News RSS results for `site:pantip.com` across Thai marketing
 * categories (`beauty`, `food`, `tech`, `finance`, `ecommerce`), extracts
 * structured Pain-Point Cards (`category`, `painPoint`, `quoteSnippet`,
 * `sourceUrl`, `publishedAt`), and upserts them into `public.raw_signals`
 * (`source_key: "gnews_th_pantip"`, `lane: "fast"`) so the central consensus
 * pipeline can corroborate recurring complaints. Categories are fetched with
 * `Promise.allSettled` isolation and polite throttling (staggered starts), so
 * one failing category never blocks its siblings. Production uses the
 * Supabase-backed store; offline tests inject a fake store and fake fetch.
 */

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { RawSignalInsert } from "@/lib/central-ingest/types";
import { canonicalUrl } from "@/lib/collect/dedup";
import { supabaseAdmin } from "@/lib/supabase/server";

export const PAIN_POINT_SOURCE_KEY = "gnews_th_pantip";
export const PAIN_POINT_SOURCE_DOMAIN = "pantip.com";
export const PAIN_POINT_SOURCE_TIER = 3;
export const PAIN_POINT_TIMEOUT_MS = 12_000;
export const PAIN_POINT_THROTTLE_MS = 250;
export const PAIN_POINT_USER_AGENT = "TrendRail/1.0 (+https://trendrail.vercel.app)";
const PAIN_POINT_PER_CATEGORY_CAP = 10;
const QUOTE_SNIPPET_MAX_CHARS = 280;

export type PainPointCategory = "beauty" | "food" | "tech" | "finance" | "ecommerce";

export const PAIN_POINT_CATEGORIES: readonly PainPointCategory[] = [
  "beauty",
  "food",
  "tech",
  "finance",
  "ecommerce",
];

export const PAIN_POINT_CATEGORY_QUERIES: Record<PainPointCategory, string> = {
  beauty: "site:pantip.com รีวิว เครื่องสำอาง OR สกินแคร์ OR ลิปสติก",
  food: "site:pantip.com รีวิว ร้านอาหาร OR อาหาร OR เบเกอรี่",
  tech: "site:pantip.com รีวิว มือถือ OR โน้ตบุ๊ก OR แอป",
  finance: "site:pantip.com ประสบการณ์ ธนาคาร OR ประกัน OR การลงทุน",
  ecommerce: "site:pantip.com รีวิว ช้อปปิ้งออนไลน์ OR สั่งของ OR ขนส่ง",
};

export type PainPointCard = {
  category: PainPointCategory;
  painPoint: string;
  quoteSnippet: string;
  sourceUrl: string;
  publishedAt: string | null;
};

export type PainPointsStore = {
  upsertSignals: (rows: RawSignalInsert[]) => Promise<number>;
};

export type PainPointFetch = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  status: number;
  ok?: boolean;
  text: () => Promise<string>;
}>;

export type RunPainPointIngestOptions = {
  fetchImpl?: PainPointFetch;
  store?: PainPointsStore;
  /** Supabase client override; ignored when `store` is provided. */
  client?: SupabaseClient;
  now?: Date | string;
  categories?: readonly PainPointCategory[];
  timeoutMs?: number;
  /** Polite-throttle stagger between category starts; default 250ms. */
  throttleMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
};

export type PainPointCategoryResult = {
  category: PainPointCategory;
  parsed: number;
  inserted: number;
  error: string | null;
};

export type PainPointIngestResult = {
  ok: boolean;
  checkedAt: string;
  totals: { parsed: number; inserted: number; categories: number; failed: number };
  categories: PainPointCategoryResult[];
};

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

function tagText(block: string, tag: string): string {
  const pattern = new RegExp(
    `<(?:[a-z0-9_-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-z0-9_-]+:)?${tag}>`,
    "i",
  );
  const inner = block.match(pattern)?.[1] ?? "";
  return decodeXml(inner).trim();
}

function cleanSnippet(raw: string): string {
  return decodeXml(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function parsePublished(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) return null;
  return new Date(trimmed).toISOString();
}

export function buildPainPointCategoryUrl(category: PainPointCategory): string {
  const query = PAIN_POINT_CATEGORY_QUERIES[category];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=th&gl=TH&ceid=TH:th`;
}

export function buildPantipPainPointUrl(category: PainPointCategory): string {
  return buildPainPointCategoryUrl(category);
}

/**
 * Pure Google News RSS → Pain-Point Cards parser for one Pantip category.
 * Items without a title or link are skipped; quotes fall back to the title.
 */
export function parsePantipPainPoints(xml: string, category: PainPointCategory): PainPointCard[] {
  if (typeof xml !== "string" || !/<rss[\s>]/i.test(xml)) return [];
  const cards: PainPointCard[] = [];
  for (const block of xml.split(/<item[\s>]/i).slice(1)) {
    const painPoint = cleanSnippet(tagText(block, "title"));
    const sourceUrl = decodeXml(tagText(block, "link"));
    if (!painPoint || !sourceUrl) continue;
    const description = cleanSnippet(tagText(block, "description"));
    const quoteSnippet = (description || painPoint).slice(0, QUOTE_SNIPPET_MAX_CHARS).trim();
    cards.push({
      category,
      painPoint,
      quoteSnippet,
      sourceUrl,
      publishedAt: parsePublished(tagText(block, "pubDate")),
    });
    if (cards.length >= PAIN_POINT_PER_CATEGORY_CAP) break;
  }
  return cards;
}

export const extractPainPointCards = parsePantipPainPoints;

export function painPointCardCategory(card: PainPointCard): PainPointCategory {
  return card.category;
}

/** Map a Pain-Point Card onto the `raw_signals` row shape (fast lane). */
export function painPointCardToRawSignal(card: PainPointCard): RawSignalInsert {
  const canonical = canonicalUrl(card.sourceUrl) || card.sourceUrl;
  const summary = card.quoteSnippet || card.painPoint;
  return {
    source_key: PAIN_POINT_SOURCE_KEY,
    source_domain: PAIN_POINT_SOURCE_DOMAIN,
    source_tier: PAIN_POINT_SOURCE_TIER,
    lane: "fast",
    canonical_url: canonical,
    url: card.sourceUrl,
    title: card.painPoint,
    summary,
    content_hash: createHash("sha256")
      .update(`${canonical}\n${card.painPoint}\n${summary}`)
      .digest("hex"),
    published_at: card.publishedAt,
    metadata: {
      kind: "pain_point",
      category: card.category,
      painPoint: card.painPoint,
      quoteSnippet: card.quoteSnippet,
      sourceUrl: card.sourceUrl,
      publishedAt: card.publishedAt,
    },
  };
}

/** Supabase-backed store used in production (service role via `supabaseAdmin`). */
export function createSupabasePainPointsStore(
  db: SupabaseClient = supabaseAdmin(),
): PainPointsStore {
  return {
    async upsertSignals(rows) {
      if (rows.length === 0) return 0;
      const { data, error } = await db
        .from("raw_signals")
        .upsert(rows, { onConflict: "source_key,canonical_url", ignoreDuplicates: true })
        .select("canonical_url");
      if (error) throw new Error(`upsert raw_signals: ${error.message}`);
      return Array.isArray(data) ? data.length : 0;
    },
  };
}

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch every configured Pantip category (staggered polite throttling +
 * `Promise.allSettled` isolation), then upsert the deduped pain-point
 * signals into `raw_signals`.
 */
export async function runPainPointIngest(
  options: RunPainPointIngestOptions = {},
): Promise<PainPointIngestResult> {
  const now = toNowDate(options.now);
  const fetchImpl: PainPointFetch = options.fetchImpl ?? (fetch as PainPointFetch);
  const timeoutMs = options.timeoutMs ?? PAIN_POINT_TIMEOUT_MS;
  const throttleMs = options.throttleMs ?? PAIN_POINT_THROTTLE_MS;
  const sleep = options.sleepImpl ?? defaultSleep;
  const store = options.store ?? createSupabasePainPointsStore(options.client ?? supabaseAdmin());
  const categories = (options.categories ?? PAIN_POINT_CATEGORIES).filter((category) =>
    PAIN_POINT_CATEGORIES.includes(category),
  );

  const settled = await Promise.allSettled(
    categories.map(async (category, index) => {
      if (index > 0 && throttleMs > 0) await sleep(throttleMs * index);
      const response = await fetchImpl(buildPainPointCategoryUrl(category), {
        headers: {
          "User-Agent": PAIN_POINT_USER_AGENT,
          Accept: "application/rss+xml, application/xml",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const status =
        typeof response.status === "number" ? response.status : response.ok === false ? 500 : 200;
      if (status >= 400) throw new Error(`HTTP ${status} for ${category}`);
      const body = await response.text();
      return parsePantipPainPoints(body, category);
    }),
  );

  const perCategory: PainPointCategoryResult[] = categories.map((category, index) => {
    const outcome = settled[index];
    if (outcome && outcome.status === "fulfilled") {
      return { category, parsed: outcome.value.length, inserted: 0, error: null };
    }
    return {
      category,
      parsed: 0,
      inserted: 0,
      error:
        outcome && outcome.status === "rejected"
          ? outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason)
          : "unknown error",
    };
  });

  const seenCanonical = new Set<string>();
  const rows: RawSignalInsert[] = [];
  const rowCategory: PainPointCategory[] = [];
  settled.forEach((outcome, index) => {
    if (outcome?.status !== "fulfilled") return;
    const category = categories[index] as PainPointCategory;
    for (const card of outcome.value) {
      const row = painPointCardToRawSignal(card);
      if (seenCanonical.has(row.canonical_url)) continue;
      seenCanonical.add(row.canonical_url);
      rows.push(row);
      rowCategory.push(category);
    }
  });

  let inserted = 0;
  if (rows.length > 0) {
    inserted = await store.upsertSignals(rows);
    // Attribute inserted rows back to their category (store counts new rows
    // only; category attribution stays best-effort for reporting).
    rows.forEach((_row, rowIndex) => {
      const category = rowCategory[rowIndex] as PainPointCategory;
      const result = perCategory.find((entry) => entry.category === category);
      if (result) result.inserted += 1;
    });
  }

  const totals = {
    parsed: perCategory.reduce((sum, entry) => sum + entry.parsed, 0),
    inserted,
    categories: perCategory.length,
    failed: perCategory.filter((entry) => entry.error !== null).length,
  };

  return {
    ok: totals.failed === 0,
    checkedAt: now.toISOString(),
    totals,
    categories: perCategory,
  };
}

export const runPainPointsIngest = runPainPointIngest;
