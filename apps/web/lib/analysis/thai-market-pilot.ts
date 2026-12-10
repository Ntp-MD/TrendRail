import { fetchPilotPage } from "@/lib/analysis/competitor-url-source";
import { decodeHtmlText } from "@/lib/lead/contracts";

/**
 * Development-only market check for iTopPlus Google Ads.
 *
 * Reads only the four fixed official pages below through fetchPilotPage
 * (bounded, SSRF-screened reads). Caller input never selects a URL.
 * Facts are short excerpts sliced from the fetched page text next to a
 * source-specific anchor; nothing is inferred from unrelated numbers.
 * Offers with different shapes (monthly vs. term bundles, thresholds)
 * are reported side by side, never ranked or normalized.
 */

export const THAI_MARKET_SCOPE = "itopplus-google-ads" as const;

export const THAI_MARKET_SOURCES = [
  { id: "itopplus", name: "iTopPlus", url: "https://www.itopplus.com/services/google-ads" },
  { id: "smejump", name: "SME Jump", url: "https://www.smejump.co.th/google-ads-2024/" },
  { id: "makewebeasy", name: "MakeWebEasy", url: "https://www.makewebeasy.com/th/adwords" },
  { id: "primal", name: "Primal", url: "https://www.primal.co.th/th/google-ads/" },
] as const;

export type ThaiMarketSourceId = (typeof THAI_MARKET_SOURCES)[number]["id"];
export type ThaiMarketSourceStatus = "verified" | "field_not_found" | "read_failed";
export type ThaiMarketFact = { id: string; excerpt: string };
export type ThaiMarketSourceResult = {
  id: ThaiMarketSourceId;
  name: string;
  url: string;
  status: ThaiMarketSourceStatus;
  facts: ThaiMarketFact[];
};
export type ThaiMarketPilotResult = {
  scope: typeof THAI_MARKET_SCOPE;
  checkedAt: string;
  sources: ThaiMarketSourceResult[];
};

type FetchedPage = { status: string; body?: string };
export type ThaiMarketFetchPage = (url: string) => Promise<FetchedPage>;

const REMOVED_BLOCKS =
  /<(script|style|template|noscript|del|s|strike)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const REMOVED_BLOCKS_WITH_HEAD =
  /<(script|style|template|noscript|del|s|strike|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const BLOCK_TAGS =
  /<\/?(?:p|div|li|tr|section|article|header|footer|main|br|h[1-6]|td|th|blockquote|figure|figcaption)\b[^>]*>/gi;
const ANY_TAG = /<[^>]*>/g;
// One complete numeric token: plain or comma-grouped integer, with an
// optional 1-2 digit decimal part on either form (68,800.50 stays whole).
// The lookarounds reject partial matches inside a malformed token such as
// 68,80, 68.800, 68,,800 or 68,800.505 instead of returning a prefix of it.
const AMOUNT = String.raw`(?<![\d.,])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![\d.,])`;

/**
 * NFKC-fold fullwidth digits/letters, then recompose Thai SARA AM.
 * U+0E33 is a Unicode composition exclusion: NFKC splits it into
 * U+0E4D + U+0E32, which would never match the typed anchors.
 */
function normalizeText(value: string): string {
  return value.normalize("NFKC").replace(/\u0e4d\u0e32/g, "\u0e33");
}

function excerptOf(raw: string): string {
  return normalizeText(decodeHtmlText(raw)).replace(/\s+/g, " ").trim().slice(0, 240);
}

function visibleText(html: string): string {
  const withoutRemoved = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(REMOVED_BLOCKS_WITH_HEAD, " ");
  const withBreaks = withoutRemoved.replace(BLOCK_TAGS, "\n").replace(ANY_TAG, " ");
  return normalizeText(decodeHtmlText(withBreaks));
}

function amountKey(token: string): string {
  const numeric = Number(token.replace(/,/g, ""));
  return Number.isFinite(numeric) ? String(numeric) : token;
}

/**
 * Collect every match for one fact ID. Equivalent repeats (same captured
 * amounts, whatever the spacing) collapse to the first excerpt; conflicting
 * amounts for the same ID omit the fact entirely rather than picking one.
 */
function matchedFact(
  text: string,
  pattern: RegExp,
  id: string,
  facts: ThaiMarketFact[],
  amountsOf: (match: RegExpMatchArray) => string[],
): void {
  const byKey = new Map<string, string>();
  for (const match of text.matchAll(pattern)) {
    const excerpt = excerptOf(match[0]);
    if (!excerpt) continue;
    const key = amountsOf(match).map(amountKey).join("|");
    if (!byKey.has(key)) byKey.set(key, excerpt);
  }
  if (byKey.size !== 1) return;
  facts.push({ id, excerpt: [...byKey.values()][0] });
}

function itopplusFacts(text: string): ThaiMarketFact[] {
  const facts: ThaiMarketFact[] = [];
  for (const months of [6, 12]) {
    const pattern = new RegExp(
      String.raw`Google\s+Advertising\s+Premier\s+Service\s+${months}\s+Months\b[^0-9฿]{0,30}?(?:฿\s*(${AMOUNT})|(${AMOUNT})\s*฿)`,
      "gi",
    );
    matchedFact(text, pattern, `google_ads_premier_${months}_months`, facts, (match) => [
      match[1] ?? match[2] ?? "",
    ]);
  }
  return facts;
}

function smejumpFacts(text: string): ThaiMarketFact[] {
  const facts: ThaiMarketFact[] = [];
  matchedFact(
    text,
    // No \b after the Thai anchor: JS word boundaries do not apply to Thai script.
    new RegExp(String.raw`ราคารวมเริ่มต้น[^\d]{0,60}?(${AMOUNT})\s*บาท\s*/\s*เดือน`, "gu"),
    "starting_total_price",
    facts,
    (match) => [match[1] ?? ""],
  );
  matchedFact(
    text,
    new RegExp(
      String.raw`ค่าบริหารโฆษณา[\s\S]{0,120}?\(\s*ขั้นต่ำ\s*(${AMOUNT})\s*บาท\s*\)`,
      "gu",
    ),
    "ad_management_fee_minimum",
    facts,
    (match) => [match[1] ?? ""],
  );
  return facts;
}

function makewebeasyFacts(text: string): ThaiMarketFact[] {
  const facts: ThaiMarketFact[] = [];
  matchedFact(
    text,
    new RegExp(
      String.raw`กรณีงบลงโฆษณา\s*ตั้งแต่\s*(${AMOUNT})\s*บาท\s*/\s*เดือน\s*ทีมงานจะคิดค่าบริการเป็น\s*(${AMOUNT})\s*%`,
      "gu",
    ),
    "service_fee_percent_with_ad_spend_threshold",
    facts,
    (match) => [match[1] ?? "", match[2] ?? ""],
  );
  return facts;
}

function primalFacts(html: string): ThaiMarketFact[] {
  // Title/H1 only: body mentions and prices elsewhere never count.
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, " ").replace(REMOVED_BLOCKS, " ");
  const candidates: string[] = [];
  const title = cleaned.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  if (title) candidates.push(decodeHtmlText(title[1].replace(ANY_TAG, " ")));
  for (const heading of cleaned.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi)) {
    candidates.push(decodeHtmlText(heading[1].replace(BLOCK_TAGS, " ").replace(ANY_TAG, " ")));
  }
  for (const candidate of candidates) {
    const text = normalizeText(candidate);
    const match = text.match(/Google\s+Premier\s+Partner/i);
    if (!match || match.index === undefined) continue;
    const excerpt =
      text.length <= 240
        ? text
        : text.slice(Math.max(0, match.index - 60), match.index + match[0].length + 60).trim();
    if (excerpt) return [{ id: "google_premier_partner", excerpt: excerptOf(excerpt) }];
  }
  return [];
}

export function extractThaiMarketFacts(id: ThaiMarketSourceId, html: string): ThaiMarketFact[] {
  if (typeof html !== "string" || !html) return [];
  if (id === "primal") return primalFacts(html);
  const text = visibleText(html);
  if (!text) return [];
  switch (id) {
    case "itopplus":
      return itopplusFacts(text);
    case "smejump":
      return smejumpFacts(text);
    case "makewebeasy":
      return makewebeasyFacts(text);
  }
}

export async function checkThaiMarketPilot(
  fetchPage: ThaiMarketFetchPage = fetchPilotPage,
  now: () => string = () => new Date().toISOString(),
): Promise<ThaiMarketPilotResult> {
  const sources = await Promise.all(
    THAI_MARKET_SOURCES.map(async (source): Promise<ThaiMarketSourceResult> => {
      let fetched: FetchedPage;
      try {
        fetched = await fetchPage(source.url);
      } catch {
        return { ...source, status: "read_failed", facts: [] };
      }
      if (fetched.status !== "ok" || typeof fetched.body !== "string") {
        return { ...source, status: "read_failed", facts: [] };
      }
      const facts = extractThaiMarketFacts(source.id, fetched.body);
      return {
        ...source,
        status: facts.length ? "verified" : "field_not_found",
        facts,
      };
    }),
  );
  return { scope: THAI_MARKET_SCOPE, checkedAt: now(), sources };
}
