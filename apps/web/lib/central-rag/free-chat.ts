/**
 * Free no-login central chat (Phase 1.4).
 *
 * `POST /api/central/chat` answers Thai marketing questions from verified
 * central knowledge only: every reply carries a Consensus Receipt built
 * exclusively from HTTPS source URLs returned by the database, and when no
 * relevant verified match exists the handler abstains honestly instead of
 * fabricating facts or links. Guests are limited by a per-IP daily quota
 * (`FREE_CHAT_DAILY_LIMIT`, default 20) reserved atomically before any
 * search or model call. The model is called with the verified evidence as
 * grounding; when no key is configured or the call fails, a deterministic
 * summary compiled from the same evidence is returned instead.
 */

import { callServerLlm, callServerLlmStream } from "@/lib/ai/adapters/server";
import { type CentralSearchResult, searchCentralKnowledge } from "@/lib/central-rag/search";
import { thaiMarketingWeek } from "@/lib/forecast/thai-calendar";
import { guestQuotaDay, hashGuestIp, reserveGuestQuota } from "@/lib/rail/guest-quota";
import { clientIpKey } from "@/lib/rail/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/server";

import { expandCentralQuery } from "./query-expansion";

export type FreeChatLang = "th" | "en";
export type FreeChatTurnRole = "user" | "assistant";
export type FreeChatTurn = { role: FreeChatTurnRole; content: string };

export type ConsensusReceiptTier = "high_consensus" | "corroborated" | "emerging" | "no_data";

export type VerifiedSource = {
  title: string;
  url: string;
  source_domain: string;
  source_tier: number | null;
  published_at: string | null;
};

export type ConsensusReceipt = {
  confidenceTier: ConsensusReceiptTier;
  verifiedSourceCount: number;
  label: string;
  sources: VerifiedSource[];
};

export type CalendarHint = {
  date: string;
  kind: string;
  labelTh: string;
  labelEn: string;
};

export type FreeChatPayload = {
  message: string;
  history: FreeChatTurn[];
  lang?: FreeChatLang;
};

/** Default guest budget for the free chat: 20 questions per IP per day. */
export const FREE_CHAT_DAILY_LIMIT = 20;
export const FREE_CHAT_MAX_MESSAGE_CHARS = 1000;
export const FREE_CHAT_MAX_HISTORY_TURNS = 8;
export const FREE_CHAT_MAX_HISTORY_CONTENT_CHARS = 2000;
export const FREE_CHAT_SIGN_IN_URL = "/login?from=free-chat";

/** Daily guest limit from `FREE_CHAT_DAILY_LIMIT`; invalid values fall back to 20. */
export function resolveFreeChatDailyLimit(
  env: Record<string, string | undefined> = process.env,
): number {
  const parsed = Number.parseInt(env.FREE_CHAT_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : FREE_CHAT_DAILY_LIMIT;
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Explicit `lang` wins; otherwise Thai script in the message implies Thai, else English. */
export function resolveFreeChatLang(message: string, requested?: FreeChatLang): FreeChatLang {
  if (requested === "th" || requested === "en") return requested;
  return /[\u0E00-\u0E7F]/u.test(message) ? "th" : "en";
}

const BROAD_OVERVIEW_THAI_PATTERNS = [
  "เทรนด์การตลาด",
  "วันนี้มีอะไร",
  "สัปดาห์นี้",
  "ผู้บริโภคไทย",
  "เทศกาล",
  "วันสำคัญ",
  "ภาพรวมตลาด",
  "ภาพรวมการตลาด",
  "เทรนด์ตอนนี้",
  "เทรนด์วันนี้",
  "เทรนด์ล่าสุด",
  "กระแสตอนนี้",
  "กระแสวันนี้",
  "เทรนด์ไทย",
] as const;

const BROAD_OVERVIEW_ENGLISH_PATTERNS = [
  "what's trending",
  "whats trending",
  "what is trending",
  "market trends",
  "market trend",
  "this week",
  "today's trends",
  "todays trends",
  "today trends",
  "trending today",
] as const;

/**
 * True for broad market-overview prompts (starter questions such as today's
 * Thai marketing trends, this week's consumer signals, or upcoming festivals)
 * that may have no direct semantic match yet can be answered from the
 * freshest verified central chunks. Specific or unrelated questions return
 * false so they keep honest `no_data` abstention.
 */
export function isBroadOverviewQuery(message: string): boolean {
  if (typeof message !== "string") return false;
  const normalized = message.toLowerCase().replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").trim();
  if (!normalized) return false;
  if (BROAD_OVERVIEW_THAI_PATTERNS.some((pattern) => normalized.includes(pattern))) return true;
  return BROAD_OVERVIEW_ENGLISH_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export type ValidateFreeChatResult =
  | { ok: true; value: FreeChatPayload }
  | { ok: false; code: "invalid_request"; message: string };

function parseLang(value: unknown): FreeChatLang | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "th" || normalized.startsWith("th-")) return "th";
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  return null;
}

/**
 * Validate `{ message (1..1000), history? (<=8 turns), lang? }`. Message and
 * turn content are trimmed; whitespace-only content is rejected.
 */
export function validateFreeChatPayload(payload: unknown): ValidateFreeChatResult {
  const fail = (message: string): ValidateFreeChatResult => ({
    ok: false,
    code: "invalid_request",
    message,
  });
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return fail("Request body must be a JSON object.");
  }
  const record = payload as Record<string, unknown>;

  if (typeof record.message !== "string") return fail("message is required.");
  const message = record.message.trim();
  if (message.length < 1 || message.length > FREE_CHAT_MAX_MESSAGE_CHARS) {
    return fail(`message must be 1..${FREE_CHAT_MAX_MESSAGE_CHARS} characters.`);
  }

  const history: FreeChatTurn[] = [];
  if (record.history !== undefined && record.history !== null) {
    if (!Array.isArray(record.history)) return fail("history must be an array.");
    if (record.history.length > FREE_CHAT_MAX_HISTORY_TURNS) {
      return fail(`history must contain at most ${FREE_CHAT_MAX_HISTORY_TURNS} turns.`);
    }
    for (const turn of record.history) {
      if (!turn || typeof turn !== "object" || Array.isArray(turn)) {
        return fail("history turns must be objects with role and content.");
      }
      const entry = turn as Record<string, unknown>;
      if (entry.role !== "user" && entry.role !== "assistant") {
        return fail('history role must be "user" or "assistant".');
      }
      if (typeof entry.content !== "string") return fail("history content must be a string.");
      const content = entry.content.trim();
      if (content.length < 1 || content.length > FREE_CHAT_MAX_HISTORY_CONTENT_CHARS) {
        return fail(
          `history content must be 1..${FREE_CHAT_MAX_HISTORY_CONTENT_CHARS} characters.`,
        );
      }
      history.push({ role: entry.role, content });
    }
  }

  const lang = parseLang(record.lang);
  if (lang === null) return fail('lang must be "th" or "en".');

  return { ok: true, value: lang ? { message, history, lang } : { message, history } };
}

const RECEIPT_LABELS: Record<ConsensusReceiptTier, Record<FreeChatLang, string>> = {
  high_consensus: {
    th: "ฉันทามติสูง — ยืนยันโดยหลายแหล่งอิสระ",
    en: "High consensus — verified by multiple independent sources",
  },
  corroborated: {
    th: "ยืนยันโดยหลายแหล่ง",
    en: "Corroborated by multiple sources",
  },
  emerging: {
    th: "สัญญาณเริ่มต้น — แหล่งเดียว โปรดใช้วิจารณญาณ",
    en: "Emerging signal — single source, treat with caution",
  },
  no_data: {
    th: "ไม่มีข้อมูลที่ยืนยันได้",
    en: "No verified data found",
  },
};

function receiptFor(
  confidenceTier: ConsensusReceiptTier,
  verifiedSourceCount: number,
  sources: VerifiedSource[],
  lang: FreeChatLang,
): ConsensusReceipt {
  return {
    confidenceTier,
    verifiedSourceCount,
    label: RECEIPT_LABELS[confidenceTier][lang],
    sources,
  };
}

/** Keep only parseable HTTPS URLs; everything else never becomes a clickable source. */
function toVerifiedSource(raw: unknown): VerifiedSource | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const url = cleanString(record.url);
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const domain = cleanString(record.source_domain).toLowerCase() || parsed.hostname;
  const tierValue = Number(record.source_tier);
  return {
    title: cleanString(record.title) || domain,
    url,
    source_domain: domain,
    source_tier: Number.isFinite(tierValue) ? Math.trunc(tierValue) : null,
    published_at:
      typeof record.published_at === "string" && record.published_at.trim()
        ? record.published_at.trim()
        : null,
  };
}

/**
 * Weak-hit floor (Phase 1.4 fix): a Central hit whose semantic score is
 * below this threshold is only trusted when the query matches it directly
 * (verbatim substring or a shared query token). Missing-data queries whose
 * best hits are weak and unrelated are dropped entirely, so the receipt
 * falls back to honest `no_data` abstention instead of citing noise.
 */
export const CENTRAL_MIN_SEMANTIC_SCORE = 0.18;

function resultSemanticScore(result: CentralSearchResult): number {
  const record = result as unknown as Record<string, unknown>;
  const value = Number(record.semantic_score ?? record.semanticScore);
  return Number.isFinite(value) ? value : 0;
}

const QUERY_MATCH_STOPWORDS = new Set([
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "the",
  "and",
  "or",
  "by",
  "a",
  "an",
  "is",
  "are",
  "กับ",
  "และ",
  "หรือ",
  "ของ",
  "ใน",
  "บน",
  "ถึง",
  "จาก",
  // Generic filler / geo-only tokens: a query must not match a chunk
  // solely on these (e.g. an unrelated TEN Bangkok article via "ไทย").
  // Distinctive tokens (market, marketing, inflation, consumer,
  // purchasing, ...) still carry macro queries through direct match.
  "ไทย",
  "thailand",
  "thai",
  "ตอนนี้",
  "ปีนี้",
  "ช่วงนี้",
  "วันนี้",
  "ยังไง",
  "อย่างไร",
  "แบบไหน",
  "อะไร",
  "ควร",
  "ช่วย",
  "สรุป",
  "วิเคราะห์",
  "บ้าง",
  "หน่อย",
  "ครับ",
  "ค่ะ",
]);

function queryTokens(query: string): string[] {
  const rawTokens = query.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return [
    ...new Set(
      rawTokens
        .map((token) => token.toLowerCase())
        .filter((token, index) => {
          if (QUERY_MATCH_STOPWORDS.has(token)) return false;
          if ([...token].length >= 3) return true;
          // Two-letter tokens only count as acronyms (AI, EV, 5G), never as
          // stray substrings of unrelated words.
          return /^[A-Z][A-Z0-9]$/u.test(rawTokens[index] ?? "");
        }),
    ),
  ];
}

/**
 * True when the query matches a result directly: the trimmed query appears
 * verbatim in the title/summary, or a distinctive query token (3+ characters,
 * or a 2-letter acronym) appears in the title/summary as a token or as a
 * Thai-style concatenated substring. Tokens from the glossary-expanded
 * query (`expandCentralQuery`, the same expansion `searchCentralKnowledge`
 * matched on) count too, so a broad Thai question whose English synonyms
 * hit an English chunk is not dropped as weak.
 */
export function hasDirectQueryMatch(query: string, result: CentralSearchResult): boolean {
  const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (!needle || !result || typeof result !== "object") return false;
  const document = `${cleanString(result.title)} ${cleanString(result.summary)}`.toLowerCase();
  if (!document) return false;
  // A stopword-only query (e.g. just "ไทย") must not pass verbatim either;
  // generic filler tokens are filtered from token matching above for the
  // same reason, so unrelated chunks cannot match solely on them.
  if (!QUERY_MATCH_STOPWORDS.has(needle) && [...needle].length >= 2 && document.includes(needle))
    return true;
  const expanded = expandCentralQuery(needle).toLowerCase();
  const documentTokens = new Set(document.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
  return [...queryTokens(needle), ...queryTokens(expanded)].some(
    (token) => documentTokens.has(token) || document.includes(token),
  );
}

/** True when a hit is strong enough to cite: semantic score >= 0.18, or a direct query match. */
export function isStrongCentralResult(query: string, result: CentralSearchResult): boolean {
  if (!result || typeof result !== "object") return false;
  if (resultSemanticScore(result) >= CENTRAL_MIN_SEMANTIC_SCORE) return true;
  return hasDirectQueryMatch(query, result);
}

/** Drop weak, unrelated Central hits so missing-data queries abstain honestly. */
export function filterWeakCentralResults<T extends CentralSearchResult>(
  query: string,
  results: readonly T[],
): T[] {
  return (Array.isArray(results) ? results : []).filter((result) =>
    isStrongCentralResult(query, result),
  );
}

function resultTier(result: CentralSearchResult): string {
  const record = result as unknown as Record<string, unknown>;
  return cleanString(
    (record.confidence_tier as string) || (record.confidenceTier as string) || result.kind || "",
  );
}

/**
 * Build the Consensus Receipt from search results. Only verified HTTPS
 * source URLs returned by the database are kept (de-duplicated by URL). A
 * result with no verifiable HTTPS source does not count toward the tier,
 * and with no qualifying result at all the receipt is honest `no_data`.
 */
export function buildConsensusReceipt(
  results: readonly CentralSearchResult[],
  lang: FreeChatLang = "th",
): ConsensusReceipt {
  const sources: VerifiedSource[] = [];
  const seenUrls = new Set<string>();
  let hasHighConsensus = false;
  let hasCorroborated = false;
  let hasEmerging = false;

  for (const result of Array.isArray(results) ? results : []) {
    if (!result || typeof result !== "object") continue;
    const verified: VerifiedSource[] = [];
    for (const raw of Array.isArray(result.sources) ? result.sources : []) {
      const source = toVerifiedSource(raw);
      if (source) verified.push(source);
    }
    if (verified.length === 0) continue;
    for (const source of verified) {
      if (!seenUrls.has(source.url)) {
        seenUrls.add(source.url);
        sources.push(source);
      }
    }
    const tier = resultTier(result);
    if (tier === "high_consensus") hasHighConsensus = true;
    else if (tier === "corroborated" || tier === "evergreen") hasCorroborated = true;
    else if (tier === "emerging" || result.is_emerging || result.kind === "emerging") {
      hasEmerging = true;
    } else if (tier) hasCorroborated = true;
    else hasEmerging = true;
  }

  if (sources.length === 0) return receiptFor("no_data", 0, [], lang);
  const confidenceTier: ConsensusReceiptTier = hasHighConsensus
    ? "high_consensus"
    : hasCorroborated
      ? "corroborated"
      : hasEmerging
        ? "emerging"
        : "no_data";
  const uniqueDomains = new Set(sources.map((source) => source.source_domain));
  if (confidenceTier === "high_consensus" && uniqueDomains.size === 1) {
    // A single domain cannot claim multiple independent sources, even at
    // the high_consensus tier; label it as an official authority instead.
    // The confidenceTier itself is unchanged.
    return {
      confidenceTier,
      verifiedSourceCount: sources.length,
      label:
        lang === "th"
          ? "ข้อมูลอ้างอิงทางการ — แหล่งข้อมูลระดับสถาบัน"
          : "Official authority source — institutional data",
      sources,
    };
  }
  if (confidenceTier === "high_consensus" && uniqueDomains.size >= 2) {
    // Keep "ฉันทามติสูง — ยืนยันโดยหลายแหล่งอิสระ" for genuinely independent
    // sources spanning at least two domains.
    return receiptFor(confidenceTier, sources.length, sources, lang);
  }
  return receiptFor(confidenceTier, sources.length, sources, lang);
}

const BANGKOK_TODAY_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function bangkokToday(now: Date): string {
  const parts = Object.fromEntries(
    BANGKOK_TODAY_PARTS.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Upcoming Thai Marketing Calendar labels (today onward within the current
 * Bangkok week). Safe fallback: any calendar failure yields no hints.
 */
export function loadCalendarHints(now: Date = new Date()): CalendarHint[] {
  try {
    const week = thaiMarketingWeek(now);
    const today = bangkokToday(now);
    return week.days
      .filter((day) => day.date >= today)
      .flatMap((day) =>
        day.labels.map((label) => ({
          date: day.date,
          kind: label.kind,
          labelTh: label.labelTh,
          labelEn: label.labelEn,
        })),
      );
  } catch {
    return [];
  }
}

function truncateText(text: string, maxChars: number): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > maxChars ? `${collapsed.slice(0, maxChars).trim()}…` : collapsed;
}

/**
 * Strip any `http://`/`https://` URL from model reply text and collapse
 * leftover empty parentheses (e.g. `(https://…)`) and stray spacing.
 * Verified receipt sources are unaffected — this only cleans reply prose.
 */
export function stripUrlsFromReply(text: string): string {
  if (!text) return text ?? "";
  let output = text.replace(/\(\s*https?:\/\/[^\s)]+\)/gi, "");
  output = output.replace(/https?:\/\/[^\s<>"'()[\]{}]+/gi, (match) => {
    const trailing = match.match(/[.,;:!?]+$/)?.[0] ?? "";
    return trailing;
  });
  output = output.replace(/\(\s*\)/g, "").replace(/<\s*>/g, "");
  output = output.replace(/[ \t]+([,.!?;:])/g, "$1");
  output = output.replace(/[ \t]{2,}/g, " ");
  output = output.replace(/[ \t]+\n/g, "\n");
  return output;
}

/** Honest abstention copy used when no verified match exists. */
export function abstentionReply(lang: FreeChatLang): string {
  return lang === "th"
    ? "ยังไม่มีข้อมูลที่ยืนยันได้สำหรับเรื่องนี้ในฐานข้อมูล TrendRail จึงตอบแบบเดาให้ไม่ได้ค่ะ ลองถามด้วยคำที่เจาะจงมากขึ้น หรือเข้าสู่ Workspace เพื่อดูสัญญาณสดและวิเคราะห์เชิงลึก"
    : "I don't have verified data on this in TrendRail yet, so I won't guess. Try a more specific question, or open the Workspace for live signals and deeper analysis.";
}

function calendarContextLine(hints: readonly CalendarHint[], lang: FreeChatLang): string {
  if (hints.length === 0) return "";
  const labels = [...new Set(hints.map((hint) => (lang === "th" ? hint.labelTh : hint.labelEn)))];
  const dates = [...new Set(hints.map((hint) => hint.date))];
  return lang === "th"
    ? `จังหวะการตลาดที่เกี่ยวข้องในสัปดาห์นี้: ${labels.join(", ")} (${dates.join(", ")})`
    : `Relevant marketing timing this week: ${labels.join(", ")} (${dates.join(", ")})`;
}

/** True for Weekly Industry Digest chunks (digest title or `digest-` cluster key). */
function isWeeklyDigestResult(result: CentralSearchResult): boolean {
  return (
    cleanString(result.title).startsWith("Weekly Industry Digest") ||
    cleanString(result.cluster_key).startsWith("digest-")
  );
}

/** First source URL of a result that is also cited in the verified receipt. */
function primaryVerifiedUrl(
  result: CentralSearchResult,
  verifiedUrls: ReadonlySet<string>,
): string | null {
  for (const raw of Array.isArray(result.sources) ? result.sources : []) {
    const source = toVerifiedSource(raw);
    if (source !== null && verifiedUrls.has(source.url)) return source.url;
  }
  return null;
}

/**
 * Strip nested `- Weekly Industry Digest — <lane> (<week>): - ` prefixes (the
 * digest title followed by its first bullet line) from fallback text, wherever
 * they appear, leaving the underlying item text.
 */
function cleanWeeklyDigestPrefixes(text: string): string {
  let output = text;
  let previous = "";
  while (output !== previous) {
    previous = output;
    output = output.replace(
      /Weekly Industry Digest\s*[—–-]\s*[^()]+?\([^)]*\)\s*:\s*(?:-\s*)?/g,
      "",
    );
  }
  return output
    .replace(/\s+/g, " ")
    .trim()
    .replace(/:\s+-\s+/g, ": ")
    .replace(/^(?:-\s+)+/, "")
    .trim();
}

/**
 * Deduplicate results sharing the same primary verified URL, preferring a
 * non-digest result over a Weekly Industry Digest entry for that URL.
 * Results without a verified primary URL are unreachable from the receipt
 * and dropped, matching the previous reachability filter.
 */
function dedupeResultsByPrimaryVerifiedUrl(
  results: readonly CentralSearchResult[],
  verifiedUrls: ReadonlySet<string>,
): CentralSearchResult[] {
  const deduped: CentralSearchResult[] = [];
  const indexByPrimaryUrl = new Map<string, number>();
  for (const result of Array.isArray(results) ? results : []) {
    if (!result || typeof result !== "object") continue;
    const primaryUrl = primaryVerifiedUrl(result, verifiedUrls);
    if (!primaryUrl) continue;
    const existingIndex = indexByPrimaryUrl.get(primaryUrl);
    if (existingIndex === undefined) {
      indexByPrimaryUrl.set(primaryUrl, deduped.length);
      deduped.push(result);
    } else if (
      isWeeklyDigestResult(deduped[existingIndex]) &&
      !isWeeklyDigestResult(result)
    ) {
      deduped[existingIndex] = result;
    }
  }
  return deduped;
}

/**
 * Deterministic grounded summary compiled only from the verified results:
 * same evidence in, same reply out. Used when the LLM is unavailable.
 */
export function buildGroundedFallbackReply(args: {
  lang: FreeChatLang;
  results: readonly CentralSearchResult[];
  receipt: ConsensusReceipt;
  calendarHints: readonly CalendarHint[];
}): string {
  const { lang, results, receipt, calendarHints } = args;
  const verifiedUrls = new Set(receipt.sources.map((source) => source.url));
  const bullets: string[] = [];
  for (const result of dedupeResultsByPrimaryVerifiedUrl(results, verifiedUrls)) {
    const title = truncateText(cleanString(result.title), 120);
    const summary = truncateText(cleanString(result.summary), 160);
    if (!title && !summary) continue;
    const body = cleanWeeklyDigestPrefixes(summary ? `${title}: ${summary}` : title);
    if (!body) continue;
    bullets.push(`- ${body}`);
    if (bullets.length >= 3) break;
  }
  if (bullets.length === 0) return abstentionReply(lang);

  const calendarLine = calendarContextLine(calendarHints, lang);
  if (lang === "th") {
    return [
      `จากแหล่งที่ตรวจสอบได้ ${receipt.verifiedSourceCount} แหล่ง สรุปได้ดังนี้`,
      ...bullets,
      ...(calendarLine ? [calendarLine] : []),
    ].join("\n");
  }
  return [
    `From ${receipt.verifiedSourceCount} verified sources:`,
    ...bullets,
    ...(calendarLine ? [calendarLine] : []),
  ].join("\n");
}

function buildLlmPrompt(args: {
  payload: FreeChatPayload;
  lang: FreeChatLang;
  results: readonly CentralSearchResult[];
  receipt: ConsensusReceipt;
  calendarHints: readonly CalendarHint[];
}): string {
  const hasHistory = args.payload.history.length > 0;
  const lines: string[] = [
    args.lang === "th"
      ? `คุณคือผู้ช่วยการตลาด TrendRail ตอบเป็นภาษาไทย ในย่อหน้าสั้น ๆ หรือ bullet สั้น ๆ ใช้เฉพาะหลักฐานที่ให้ไว้ด้านล่างเท่านั้น ห้ามแต่งข้อเท็จจริง ตัวเลข หรือลิงก์ที่ไม่อยู่ในหลักฐาน อ้างอิงหลักฐานด้วยเลขในวงเล็บเหลี่ยมที่แสดงข้างรายการแต่ละข้อเท่านั้น เช่น [1] [2] หรือ [1][2] ให้ใช้เลขในวงเล็บเหลี่ยมที่แสดงข้างรายการนั้นเป๊ะ ๆ ห้ามเปลี่ยนเลข ห้ามเรียงลำดับใหม่ และ never renumber เลขเหล่านั้น ห้ามเขียน URL หรือลิงก์ใด ๆ รวมถึงลิงก์ที่เดาจากชื่อโดเมน ห้ามพูดถึงการทำงานภายในหรือป้ายกำกับของหลักฐาน ห้ามใช้วลี meta อย่าง "ในหลักฐานที่ให้มา" ให้ตอบเนื้อหาโดยตรงโดยไม่ต้องอธิบายที่มาของหลักฐาน หากหลักฐานไม่พอให้บอกตรง ๆ ว่าไม่มีข้อมูลที่ยืนยันได้${hasHistory ? ` ห้ามทักทายซ้ำว่า "สวัสดี" เพราะบทสนทนาเริ่มแล้ว ให้ตอบเนื้อหาต่อทันทีโดยไม่ต้องกล่าวทักทายอีก` : ""}`
      : `You are the TrendRail marketing assistant. Reply in English in plain short paragraphs or short bullets, using ONLY the evidence below. Never invent facts, numbers, or links that are not in the evidence. Cite evidence only with the exact bracketed number(s) shown next to each item, such as [1], [2], or [1][2], and never renumber them (ห้ามเปลี่ยนเลขหรือเรียงลำดับใหม่). Never write any URL or any link, including links guessed from a domain name. Never refer to internal workings or evidence labels. Avoid raw meta phrasing such as "in the evidence provided" or "ในหลักฐานที่ให้มา"; answer directly without describing where the evidence came from. If the evidence is insufficient, say so plainly.${hasHistory ? ` Do not repeat a greeting such as "สวัสดี" because the conversation has already started; continue with the answer directly.` : ""}`,
    "",
    `คำถามล่าสุด: ${args.payload.message}`,
  ];
  const history = args.payload.history.slice(-4);
  if (history.length > 0) {
    lines.push("", "บทสนทนาก่อนหน้า:");
    for (const turn of history) {
      lines.push(`- ${turn.role === "user" ? "ผู้ใช้" : "ผู้ช่วย"}: ${truncateText(turn.content, 300)}`);
    }
  }
  lines.push("", "หลักฐาน:");
  const verifiedUrls = new Set(args.receipt.sources.map((source) => source.url));
  // Receipt indices are the citation numbers: map each verified URL to its
  // 1-based position in receipt.sources so inline [n] citations align with
  // the receipt list the UI renders, instead of a per-prompt cluster counter.
  const indexByUrl = new Map<string, number>(
    args.receipt.sources.map((source, index): [string, number] => [source.url, index + 1]),
  );
  const evidenceResults = dedupeResultsByPrimaryVerifiedUrl(
    Array.isArray(args.results) ? args.results : [],
    verifiedUrls,
  ).slice(0, 4);
  for (const result of evidenceResults) {
    if (!result || typeof result !== "object") continue;
    const verifiedSources = (Array.isArray(result.sources) ? result.sources : [])
      .map((raw: unknown) => toVerifiedSource(raw))
      .filter(
        (source: VerifiedSource | null): source is VerifiedSource =>
          source !== null && verifiedUrls.has(source.url),
      );
    if (verifiedSources.length === 0) continue;
    const citationIndices = [
      ...new Set(
        verifiedSources
          .map((source) => indexByUrl.get(source.url))
          .filter((index): index is number => typeof index === "number"),
      ),
    ].sort((a, b) => a - b);
    if (citationIndices.length === 0) continue;
    const citationTag = citationIndices.map((index) => `[${index}]`).join("");
    const domain =
      cleanString(verifiedSources[0].source_domain) ||
      (() => {
        try {
          return new URL(verifiedSources[0].url).hostname;
        } catch {
          return "";
        }
      })();
    const title = stripUrlsFromReply(truncateText(cleanString(result.title), 120));
    const summary = stripUrlsFromReply(truncateText(cleanString(result.summary), 220));
    const parts = [citationTag];
    if (title) parts.push(title);
    if (summary) parts.push(summary);
    const body = parts.join(" — ").replace(`${citationTag} —`, citationTag);
    lines.push(`- ${body}${domain ? ` (${domain})` : ""}`);
  }
  const calendarLine = calendarContextLine(args.calendarHints, args.lang);
  if (calendarLine) lines.push("", calendarLine);
  return lines.join("\n");
}

/** Maximum number of freshest verified chunks used for a broad-overview answer. */
export const BROAD_OVERVIEW_FALLBACK_LIMIT = 5;

export type BroadOverviewFallbackReader = (
  limit?: number,
) => Promise<readonly CentralSearchResult[]>;

function broadOverviewPublishedAt(row: Record<string, unknown>): string | null {
  for (const candidate of [row.published_at, row.publishedAt, row.updated_at, row.updatedAt]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (candidate instanceof Date && Number.isFinite(candidate.getTime())) {
      return candidate.toISOString();
    }
  }
  return null;
}

function normalizeBroadOverviewResult(raw: unknown, index: number): CentralSearchResult | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const title = cleanString(row.title);
  const summary = cleanString(row.summary);
  const sources = Array.isArray(row.sources) ? row.sources : [];
  if (!title && !summary && sources.length === 0) return null;
  const tier = cleanString(row.confidence_tier) || cleanString(row.confidenceTier);
  const confidenceTier = tier || "corroborated";
  const semanticValue = Number(row.semantic_score ?? row.semanticScore);
  const semanticScore = Number.isFinite(semanticValue) ? semanticValue : 1;
  const freshnessValue = Number(row.freshness_weight ?? row.freshnessWeight);
  const freshnessWeight = Number.isFinite(freshnessValue) ? freshnessValue : 1;
  const finalValue = Number(row.final_score ?? row.finalScore);
  const sourceCountValue = Number(row.source_count ?? row.sourceCount);
  return {
    id: cleanString(row.id) || cleanString(row.cluster_key) || `broad-overview-${index + 1}`,
    cluster_key:
      typeof row.cluster_key === "string"
        ? row.cluster_key
        : typeof row.clusterKey === "string"
          ? row.clusterKey
          : cleanString(row.id) || null,
    title,
    summary,
    lane: cleanString(row.lane) || "media",
    confidence_tier: confidenceTier,
    source_count: Number.isFinite(sourceCountValue)
      ? Math.max(0, Math.trunc(sourceCountValue))
      : sources.length,
    has_tier1_authority: row.has_tier1_authority === true || row.hasTier1Authority === true,
    is_evergreen:
      row.is_evergreen === true || row.isEvergreen === true || confidenceTier === "evergreen",
    sources,
    published_at: broadOverviewPublishedAt(row),
    semantic_score: semanticScore,
    freshness_weight: freshnessWeight,
    final_score: Number.isFinite(finalValue) ? finalValue : semanticScore * freshnessWeight,
    kind: "promoted",
    label: confidenceTier === "high_consensus" ? "Verified Market Consensus" : "Corroborated",
    is_emerging: false,
  };
}

/**
 * Default broad-overview fallback reader: the freshest verified chunks from
 * `central_knowledge_chunks` (high-consensus or corroborated only), newest
 * `updated_at` first, capped at 5. Injectable via `FreeChatDeps` for tests.
 */
export async function fetchBroadOverviewFallback(
  limit: number = BROAD_OVERVIEW_FALLBACK_LIMIT,
): Promise<CentralSearchResult[]> {
  const capped =
    Number.isFinite(limit) && limit > 0
      ? Math.min(Math.trunc(limit), BROAD_OVERVIEW_FALLBACK_LIMIT)
      : BROAD_OVERVIEW_FALLBACK_LIMIT;
  const { data, error } = await supabaseAdmin()
    .from("central_knowledge_chunks")
    .select(
      "id, cluster_key, title, summary, lane, confidence_tier, source_count, has_tier1_authority, is_evergreen, sources, published_at, updated_at",
    )
    .in("confidence_tier", ["high_consensus", "corroborated"])
    .order("updated_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`broad overview fallback: ${error.message}`);
  return (Array.isArray(data) ? data : [])
    .map((row, index) => normalizeBroadOverviewResult(row, index))
    .filter((row): row is CentralSearchResult => row !== null)
    .slice(0, capped);
}

export type FreeChatDeps = {
  searchFn?: typeof searchCentralKnowledge;
  /** Broad-overview fallback reader; defaults to `fetchBroadOverviewFallback` (Supabase admin). */
  fetchBroadOverviewFallbackFn?: BroadOverviewFallbackReader;
  /** Alias for `fetchBroadOverviewFallbackFn`. */
  broadOverviewFallbackFn?: BroadOverviewFallbackReader;
  /** Alias for `fetchBroadOverviewFallbackFn`. */
  fallbackReaderFn?: BroadOverviewFallbackReader;
  callLlmFn?: typeof callServerLlm;
  callLlmStreamFn?: typeof callServerLlmStream;
  callServerLlmStream?: typeof callServerLlmStream;
  callModelStreamFn?: typeof callServerLlmStream;
  llmStreamFn?: typeof callServerLlmStream;
  reserveQuotaFn?: typeof reserveGuestQuota;
  hashIpFn?: typeof hashGuestIp;
  quotaDayFn?: (date?: Date) => string;
  clientIpFn?: typeof clientIpKey;
  loadHintsFn?: (now: Date) => CalendarHint[];
  dailyLimit?: number;
  nowFn?: () => Date;
};

/** Optional server-reported model/provider metadata from a successful LLM call. */
function llmMetaFrom(result: { model?: unknown; provider?: unknown }): {
  model?: string;
  provider?: string;
} {
  const meta: { model?: string; provider?: string } = {};
  if (typeof result.model === "string" && result.model.trim()) meta.model = result.model;
  if (typeof result.provider === "string" && result.provider.trim()) {
    meta.provider = result.provider;
  }
  return meta;
}

function jsonError(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Handle `POST /api/central/chat`: validate, reserve guest quota, search
 * verified central knowledge, build the Consensus Receipt, then answer via
 * the LLM grounded in that evidence (deterministic fallback when the model
 * is unavailable). Dependencies are injectable for offline tests.
 */
export async function handleFreeChatRequest(
  request: Request,
  deps: FreeChatDeps = {},
): Promise<Response> {
  const startedAt = Date.now();

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError(400, {
      ok: false,
      code: "invalid_request",
      message: "Request body must be valid JSON.",
    });
  }
  const checked = validateFreeChatPayload(payload);
  if (!checked.ok) {
    return jsonError(400, { ok: false, code: checked.code, message: checked.message });
  }
  const value = checked.value;
  const lang = resolveFreeChatLang(value.message, value.lang);
  const now = deps.nowFn ? deps.nowFn() : new Date();

  const clientIpFn = deps.clientIpFn ?? clientIpKey;
  const hashIpFn = deps.hashIpFn ?? hashGuestIp;
  const quotaDayFn = deps.quotaDayFn ?? guestQuotaDay;
  const reserveQuotaFn = deps.reserveQuotaFn ?? reserveGuestQuota;
  const limit = deps.dailyLimit ?? resolveFreeChatDailyLimit();

  let allowed: boolean;
  try {
    allowed = await reserveQuotaFn(hashIpFn(clientIpFn(request.headers)), quotaDayFn(now), limit);
  } catch {
    return jsonError(503, { ok: false, code: "quota_unavailable" });
  }
  if (!allowed) {
    return jsonError(429, {
      ok: false,
      code: "quota_exceeded",
      signInUrl: FREE_CHAT_SIGN_IN_URL,
    });
  }

  const searchFn = deps.searchFn ?? searchCentralKnowledge;
  let results: CentralSearchResult[];
  try {
    const found = await searchFn(value.message, { limit: 6, includeEmerging: true });
    results = Array.isArray(found) ? found : [];
  } catch {
    return jsonError(503, { ok: false, code: "search_unavailable" });
  }

  // Phase 1.4 abstention fix: weak hits (semantic < 0.18) with no direct
  // query token/substring match are dropped before receipt building, so a
  // missing-data query returns `no_data` instead of citing unrelated noise.
  let strongResults = filterWeakCentralResults(value.message, results);

  // Broad-overview starter fallback: when `searchCentralKnowledge` returns
  // 0 hits for a broad overview prompt (no strong result survives the
  // weak-hit floor above), answer from the freshest verified chunks and
  // build the normal grounded Consensus Receipt. Unrelated queries never
  // reach this branch and keep honest `no_data` abstention.
  if ((results.length === 0 || strongResults.length === 0) && isBroadOverviewQuery(value.message)) {
    try {
      const fallbackReader =
        deps.fetchBroadOverviewFallbackFn ??
        deps.broadOverviewFallbackFn ??
        deps.fallbackReaderFn ??
        fetchBroadOverviewFallback;
      const fallbackRows = await fallbackReader(BROAD_OVERVIEW_FALLBACK_LIMIT);
      const fallbackResults = (Array.isArray(fallbackRows) ? fallbackRows : [])
        .map((row, index) => normalizeBroadOverviewResult(row, index))
        .filter((row): row is CentralSearchResult => row !== null)
        .slice(0, BROAD_OVERVIEW_FALLBACK_LIMIT);
      if (fallbackResults.length > 0) {
        strongResults = fallbackResults;
      }
    } catch {
      // Fall through to honest abstention below.
    }
  }

  const receipt = buildConsensusReceipt(strongResults, lang);

  let calendarHints: CalendarHint[] = [];
  try {
    calendarHints = (deps.loadHintsFn ?? loadCalendarHints)(now);
    if (!Array.isArray(calendarHints)) calendarHints = [];
  } catch {
    calendarHints = [];
  }

  const signInHandoffUrl = `${FREE_CHAT_SIGN_IN_URL}&prompt=${encodeURIComponent(value.message)}`;
  const wantsEventStream = (request.headers.get("accept") ?? "").includes("text/event-stream");

  let llmMeta: { model?: string; provider?: string } = {};

  const buildReply = async (): Promise<string> => {
    if (receipt.confidenceTier === "no_data") {
      return abstentionReply(lang);
    }
    const callLlmFn = deps.callLlmFn ?? callServerLlm;
    let answered: string | null = null;
    try {
      const llm = await callLlmFn(
        buildLlmPrompt({ payload: value, lang, results: strongResults, receipt, calendarHints }),
        {
          temperature: 0.2,
          maxOutputTokens: 700,
          responseMimeType: null,
          reasoningEffort: "low",
          timeoutMs: 25_000,
        },
      );
      if (llm?.ok) {
        const text =
          typeof llm.text === "string" ? stripUrlsFromReply(llm.text.trim()).trim() : "";
        if (text) {
          answered = text;
          llmMeta = llmMetaFrom(llm);
        }
      }
    } catch {
      answered = null;
    }
    return (
      answered ??
      buildGroundedFallbackReply({ lang, results: strongResults, receipt, calendarHints })
    );
  };

  if (!wantsEventStream) {
    const reply = await buildReply();
    return Response.json(
      {
        ok: true,
        reply,
        receipt,
        calendarHints,
        latencyMs: Math.max(0, Date.now() - startedAt),
        signInHandoffUrl,
        ...llmMeta,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // SSE path: validation, quota, and retrieval have already passed above, so
  // failures there returned normal JSON. Emit meta first, then streamed
  // deltas, then done with the exact JSON payload as its body.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown): void => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Client disconnected (Stop) — the stream is already closed.
        }
      };
      send("meta", { receipt, calendarHints, signInHandoffUrl });

      let reply: string;
      if (receipt.confidenceTier === "no_data") {
        reply = abstentionReply(lang);
        send("delta", { text: reply });
      } else {
        reply = buildGroundedFallbackReply({
          lang,
          results: strongResults,
          receipt,
          calendarHints,
        });
        const callLlmStreamFn =
          deps.callLlmStreamFn ??
          deps.callServerLlmStream ??
          deps.callModelStreamFn ??
          deps.llmStreamFn ??
          callServerLlmStream;
        let streamedText = "";
        let emittedDelta = false;
        if (typeof callLlmStreamFn === "function") {
          try {
            const prompt = buildLlmPrompt({
              payload: value,
              lang,
              results: strongResults,
              receipt,
              calendarHints,
            });
            const llm = await callLlmStreamFn([{ role: "user", content: prompt }], {
              temperature: 0.2,
              maxOutputTokens: 700,
              reasoningEffort: "low",
              timeoutMs: 25_000,
              signal: request.signal,
              onDelta: (text: string) => {
                if (!text) return;
                streamedText += text;
                const cleaned = stripUrlsFromReply(text);
                if (!cleaned) return;
                emittedDelta = true;
                send("delta", { text: cleaned });
              },
            });
            const resultText =
              llm?.ok && typeof llm.text === "string"
                ? stripUrlsFromReply(llm.text.trim()).trim()
                : "";
            if (llm?.ok && (resultText || streamedText.trim())) {
              reply = resultText || stripUrlsFromReply(streamedText.trim()).trim();
              if (reply) llmMeta = llmMetaFrom(llm);
              if (!reply) {
                reply = buildGroundedFallbackReply({
                  lang,
                  results: strongResults,
                  receipt,
                  calendarHints,
                });
                if (!emittedDelta) {
                  emittedDelta = true;
                  send("delta", { text: reply });
                }
              } else if (!streamedText.trim() && resultText) {
                emittedDelta = true;
                send("delta", { text: resultText });
              }
            } else if (!emittedDelta) {
              send("delta", { text: reply });
            }
          } catch {
            if (!emittedDelta) send("delta", { text: reply });
          }
        } else if (!emittedDelta) {
          send("delta", { text: reply });
        }
      }

      send("done", {
        ok: true,
        reply,
        receipt,
        calendarHints,
        latencyMs: Math.max(0, Date.now() - startedAt),
        signInHandoffUrl,
        ...llmMeta,
      });
      try {
        controller.close();
      } catch {
        // Already closed by a disconnect.
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
