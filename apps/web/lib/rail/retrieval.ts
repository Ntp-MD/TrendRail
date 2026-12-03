import "server-only";

import { callServerLlm } from "@/lib/ai/adapters/server";
import type { PublicPersonaContext } from "@/lib/lead/contracts";
import type { RailTurn, RailWebSource } from "@/lib/rail/contracts";
import {
  isRailNavigationQuestion,
  type RailDestination,
  railBreadcrumb,
  railHref,
  railMatchDestination,
  railStarterChips,
} from "@/lib/rail/product-map";

/** Public, source-backed web lookup bound for interactive chat (~15 s, no job row). */
export const RAIL_WEB_TIMEOUT_MS = 10_000;

const PRIVATE_EN =
  /\b(my|our|we|us|i|me|saved|goal|goals|profile|workspace|account|competitors?|analysis|plan|subscription|quota|sales|unit cost|cost|margin|report)\b/gi;
const PRIVATE_TH =
  /เป้าหมาย|ของเรา|ที่บันทึก|โปรไฟล์|พื้นที่ทำงาน|บัญชี|คู่แข่ง|แผนของเรา|แพ็กเกจ|โควตา|ยอดขาย|ต้นทุน|รายงานของเรา/g;
const PRIVATE_CLAUSE =
  /\b(?:my|our|ours|saved|workspace|account|subscription|quota|unit costs?|margins?|revenue|sales|internal|confidential|private)\b|ของ(?:ฉัน|เรา)|ที่บันทึก|พื้นที่ทำงาน|บัญชี|โควตา|ยอดขาย|ต้นทุน|กำไร|ข้อมูลภายใน|ข้อมูลส่วนตัว/i;
const STOPWORDS = new Set([
  "what",
  "did",
  "set",
  "is",
  "the",
  "and",
  "how",
  "why",
  "when",
  "where",
  "this",
  "that",
  "compare",
  "with",
  "to",
  "of",
  "for",
  "do",
  "does",
]);

/**
 * Only public terms leave the server. Private possessives and workspace-record nouns are
 * removed; if nothing meaningful remains there is no search.
 */
export function buildPublicSearchQuery(
  message: string,
  scopeValues: Array<string | null> = [],
): string | null {
  const publicClauses = message
    .normalize("NFKC")
    .split(/[;,\n]+|\s+(?:vs\.?|versus|with|than|and|but)\s+|เทียบกับ|เมื่อเทียบกับ/iu)
    .filter((clause) => {
      if (PRIVATE_CLAUSE.test(clause)) return false;
      const normalized = clause.toLowerCase().replace(/\s+/g, " ").trim();
      return !scopeValues.some(
        (value) =>
          value &&
          normalized.includes(value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()),
      );
    });
  const cleaned = publicClauses
    .join(" ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, " ")
    .replace(PRIVATE_EN, " ")
    .replace(PRIVATE_TH, " ")
    .replace(/คืออะไร|อะไร|อย่างไร|ทำไม|ที่ไหน|เมื่อไร|หรือไม่|หรือ|ไหม|ครับ|ค่ะ|คะ|และ|กับ|ว่า/g, " ")
    .replace(/\p{N}+/gu, " ")
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = cleaned.split(/\s+/).filter((token) => token.length > 1);
  const meaningful = tokens.filter(
    (token) =>
      /[\u0E00-\u0E7F]/.test(token) || (token.length > 3 && !STOPWORDS.has(token.toLowerCase())),
  );
  if (meaningful.length === 0) return null;
  const bounded = cleaned.length > 200 ? cleaned.slice(0, 200).replace(/\s+\S*$/, "") : cleaned;
  return bounded.trim() || null;
}

/** Convert collected web items into bounded source cards; excerpts stay data-side. */
export function toRailWebSources(
  items: ReadonlyArray<{
    url: string;
    title: string;
    published?: string;
    body?: string;
  }>,
  checkedAt: string,
): RailWebSource[] {
  const seen = new Set<string>();
  const sources: RailWebSource[] = [];
  for (const item of items) {
    let parsed: URL;
    try {
      parsed = new URL(item.url);
    } catch {
      continue;
    }
    parsed.search = "";
    parsed.hash = "";
    const url = parsed.toString();
    const domain = parsed.hostname.replace(/^www\./, "");
    if (!domain) continue;
    const key = `${domain}${parsed.pathname}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({
      title: item.title.trim().slice(0, 160),
      url,
      domain,
      published: item.published || undefined,
      checkedAt,
      excerpt: item.body
        ? item.body
            .replace(/\p{Cc}/gu, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 400)
        : undefined,
    });
    if (sources.length >= 4) break;
  }
  return sources;
}

export type PublicSearchResult = { status: "ok"; sources: RailWebSource[] } | { status: "error" };

/** Calls the existing signed Agent Reach web path directly: no job, no stored results. */
export async function searchPublicWeb(
  query: string,
  options: { timeoutMs?: number; now?: Date; signal?: AbortSignal } = {},
): Promise<PublicSearchResult> {
  const timeoutMs = options.timeoutMs ?? RAIL_WEB_TIMEOUT_MS;
  const checkedAt = (options.now ?? new Date()).toISOString();
  if (options.signal?.aborted) return { status: "error" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { collectReachWeb } = await import("@/lib/collect/agent-reach");
    const search = collectReachWeb(query, timeoutMs, options.signal);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("rail web search timed out")), timeoutMs);
    });
    const result = (await Promise.race([search, timeout])) as {
      items: ReadonlyArray<{ url: string; title: string; published?: string; body?: string }>;
    };
    if (options.signal?.aborted) return { status: "error" };
    return { status: "ok", sources: toRailWebSources(result.items, checkedAt) };
  } catch {
    return { status: "error" };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type RailIntent = {
  kind: "workspace" | "web" | "general";
  topics: Array<"profile" | "competitors" | "usage" | "plan" | "jobs" | "items" | "analysis">;
  privateQuestion: boolean;
  wantsWeb: boolean;
};

const WEB_WORDS =
  /search|look up|find online|news|promotion|promo|deal|price|offer|competitor|current|today|this week|latest|review|compare|best|recommend|near me|nearby|weather|forecast|stock|exchange rate|regulation|law|travel|flight|hotel|restaurant|menu|opening hours|schedule|score|match|release|launch|who is|what happened|how much|20\d{2}|search the web|เว็บ|ค้นหา|ข่าว|โปรโมชัน|โปร|ราคา|ลดราคา|สัปดาห์นี้|วันนี้|ล่าสุด|รีวิว|เปรียบเทียบ|แนะนำ|ใกล้ฉัน|สภาพอากาศ|ค่าเงิน|กฎหมาย|ตาราง|ผลบอล|เปิดตัว/i;
const PROFILE_WORDS =
  /business profile|business information|our business|what do we sell|ข้อมูลธุรกิจ|ธุรกิจของเรา/i;
const COMPETITOR_WORDS = /competitor|competitors|คู่แข่ง/i;
const USAGE_WORDS = /usage|quota|limit|โควตา|การใช้งาน/i;
const PLAN_WORDS =
  /\b(?:content plan|weekly plan|calendar|(?:my|our|saved|workspace) (?:current )?plan)\b|แผนคอนเทนต์|แผนรายสัปดาห์|แผนที่บันทึก/i;
const JOB_WORDS = /job|jobs|queue|คิว|งานเก็บข้อมูล/i;
const ITEMS_WORDS =
  /collected|records?|items?|sources?|changed|anything new|how many .*saved|รายการที่เก็บ|ข่าวที่เก็บ|เก็บไว้กี่|เปลี่ยน|อัปเดตใหม่|แหล่งข่าว/i;
const ANALYSIS_WORDS = /analysis|swot|วิเคราะห์/i;
const PRIVATE_WORDS =
  /\b(my|our|we|us|i|me|saved|goal|goals|profile|workspace|account|competitors?)\b|ของเรา|เป้าหมาย|ที่บันทึก|โปรไฟล์|พื้นที่ทำงาน|บัญชี|คู่แข่ง/i;

export function classifyRailIntent(message: string): RailIntent {
  const topics: RailIntent["topics"] = [];
  if (PROFILE_WORDS.test(message)) topics.push("profile");
  if (COMPETITOR_WORDS.test(message)) topics.push("competitors");
  if (USAGE_WORDS.test(message)) topics.push("usage");
  if (PLAN_WORDS.test(message)) topics.push("plan");
  if (JOB_WORDS.test(message)) topics.push("jobs");
  if (ITEMS_WORDS.test(message)) topics.push("items");
  if (ANALYSIS_WORDS.test(message)) topics.push("analysis");
  const privateQuestion = PRIVATE_WORDS.test(message);
  const wantsWeb = WEB_WORDS.test(message);
  if (topics.length > 0 && privateQuestion) {
    return { kind: "workspace", topics, privateQuestion, wantsWeb };
  }
  if (wantsWeb) return { kind: "web", topics, privateQuestion, wantsWeb };
  if (topics.length > 0) return { kind: "workspace", topics, privateQuestion, wantsWeb };
  return { kind: "general", topics, privateQuestion, wantsWeb };
}

export type NavigationReply = {
  dest: RailDestination;
  textTh: string;
  textEn: string;
};

function breadcrumbLine(dest: RailDestination, lang: "th" | "en"): string {
  const trail = railBreadcrumb(dest.id, lang);
  const href = railHref(dest);
  return lang === "th"
    ? `เปิด ${trail.join(" → ")} ได้ที่ ${href}`
    : `Open ${trail.join(" → ")} at ${href}`;
}

/** True when the user explicitly asks not to search the public web. */
export function wantsWebOptOut(message: string): boolean {
  return /\b(don't|do not|no|without|skip|avoid)\s+(search\s+)?(the\s+)?web\b|ไม่ต้องค้นเว็บ|ไม่ค้นเว็บ|ไม่ใช้เว็บ/i.test(
    message,
  );
}

export function asksForAccountSubscription(message: string): boolean {
  return /\b(?:subscription|billing plan|account plan|paid tier)\b|\b(?:which|what) plan\b.*\b(?:this account|my account|our account)\b|แพ็กเกจ/i.test(
    message,
  );
}

export function isPublicOfferComparison(message: string): boolean {
  const comparison =
    /\b(compare|versus|vs|difference|cheaper|less than|costs? less|lower price)\b|เปรียบเทียบ|ถูกกว่า|ต่างกัน/i;
  const offer = /\b(lunch|offer|promo(?:tion)?|deal|menu|price)\b|มื้อกลางวัน|โปรโม|ข้อเสนอ|ราคา/i;
  const publicSide =
    /\b(nearby|near me|competitors?|public|external|other restaurants?)\b|ใกล้|คู่แข่ง|สาธารณะ|จากภายนอก/i;
  return (
    comparison.test(message) &&
    offer.test(message) &&
    (publicSide.test(message) ||
      Boolean(buildPublicSearchQuery(message) && PRIVATE_CLAUSE.test(message)))
  );
}

export function needsCurrentPublicFacts(message: string): boolean {
  return /\b(current|currently|today|this week|latest|now|still|yesterday|valid|open right now|available|in effect|right now|tomorrow)\b|วันนี้|ตอนนี้|ปัจจุบัน|สัปดาห์นี้|ล่าสุด|ยังเปิด|มีผล|พรุ่งนี้/i.test(
    message,
  );
}

export function asksForPracticalGuidance(message: string): boolean {
  return (
    !needsCurrentPublicFacts(message) &&
    /\b(?:how can|how do|ways to|tips (?:for|to)|ideas (?:for|to)|strategy (?:for|to)|advice on)\b.{0,100}\b(?:reach|attract|engage|market to|promote|build awareness|retain|find new customers)\b|(?:ทำอย่างไร|ยังไง|วิธี|ไอเดีย|แนะนำ).{0,60}(?:เข้าถึงลูกค้า|หาลูกค้า|โปรโมตร้าน)/i.test(
      message,
    )
  );
}

/** True when the turn asks about private account state, subscription, quota, or saved workspace records. */
export function isPrivateAccountOrWorkspaceQuestion(message: string): boolean {
  const trimmed = message.trim();
  if (isNavigationIntent(trimmed)) return false;
  const asksWhichPlan =
    /\b(which|what)\s+(plan|subscription|tier)\b.*\b(account|i|we|this|my|our)\b|\b(my|our|this account's?)\s+(current\s+)?(plan|subscription|tier|quota)\b|ตอนนี้.{0,12}(ใช้|มี)?แพ็กเกจอะไร|แพ็กเกจของ(ฉัน|เรา|บัญชีนี้)|โควตา(ที่เหลือ|คงเหลือ)/i.test(
      trimmed,
    );
  const asksSalesOrSaved =
    /\b(my|our|we|i)\b[\s\S]*\b(sales|revenue|saved|remaining quota|quota left|records?|items?|collected)\b|ยอดขายของเรา|ข้อมูลที่(เรา)?บันทึก|เก็บไว้กี่รายการ|โควตาเหลือ/i.test(
      trimmed,
    );
  return asksWhichPlan || asksSalesOrSaved || asksAboutWorkspaceRecords(trimmed);
}

/** True when the turn asks for arithmetic on numbers already supplied in the conversation. */
export function isConversationArithmeticQuestion(
  message: string,
  history: RailTurn[] = [],
): boolean {
  const combined = [...history.slice(-4).map((turn) => turn.content), message].join(" ");
  const hasNumbers = (combined.match(/\b\d+(?:\.\d+)?\b/g) ?? []).length >= 2;
  const asksMath =
    /\b(cost|margin|shortfall|difference|match(ing)?|profit|loss|per unit|how much would)\b|ส่วนต่าง|ขาดทุน|กำไร|ต้นทุน|ต่างกันเท่าไร|ถ้าขายราคา/i.test(
      message,
    );
  const asksPublicToday =
    /\b(today|current|apply to everyone|valid|branch|public|offer|promotion|terms)\b|วันนี้|ทุกคน|สาขา|เงื่อนไข|โปรโมชัน/i.test(
      message,
    );
  return hasNumbers && asksMath && !asksPublicToday;
}

export type ModelSearchDecision = {
  needsWeb: boolean;
  publicQuery: string | null;
  clarification: string | null;
  malformed?: boolean;
  timeout?: boolean;
};

/**
 * For ambiguous or mixed turns, ask the existing SenseNova JSON adapter what facts
 * are needed and whether an independently public query is warranted.
 * Treats malformed output or timeout as insufficient evidence (needsWeb: false).
 */
export async function decidePublicSearchWithModel(
  input: { message: string; history: RailTurn[]; lang: "th" | "en" },
  callModel: typeof callServerLlm = callServerLlm,
): Promise<ModelSearchDecision> {
  const recent = input.history
    .slice(-4)
    .map((turn) => `${turn.role}: ${turn.content.slice(0, 300)}`)
    .join("\n");
  const prompt = `Decide if this TrendRail user turn needs a public web search.
Return strict JSON only:
{"needsWeb":true|false,"publicQuery":"public business/offer terms only or null","clarification":"one concrete question only if two answers differ and only the user can resolve, else null"}
Rules:
- Never include private unit costs, report values, workspace names, account IDs, or personal details in publicQuery.
- Set needsWeb=false for private account questions, pure arithmetic on user-supplied numbers, or product navigation.
- Language for clarification: ${input.lang === "th" ? "Thai" : "English"}.
Recent conversation:
${recent || "(none)"}
Latest user message:
${input.message}`;
  try {
    const res = await callModel(prompt, { timeoutMs: 6_000, maxOutputTokens: 512 });
    if (!res.ok) {
      return {
        needsWeb: false,
        publicQuery: null,
        clarification: null,
        malformed: true,
        timeout: res.code === "network_error" && /timeout|abort/i.test(res.message),
      };
    }
    const parsed = JSON.parse(res.text) as {
      needsWeb?: unknown;
      publicQuery?: unknown;
      clarification?: unknown;
    };
    if (typeof parsed.needsWeb !== "boolean") {
      return { needsWeb: false, publicQuery: null, clarification: null, malformed: true };
    }
    const rawQuery = typeof parsed.publicQuery === "string" ? parsed.publicQuery : null;
    const safeQuery = parsed.needsWeb && rawQuery ? buildPublicSearchQuery(rawQuery) : null;
    const clarification =
      typeof parsed.clarification === "string" && parsed.clarification.trim()
        ? parsed.clarification.trim().slice(0, 240)
        : null;
    return { needsWeb: parsed.needsWeb, publicQuery: safeQuery, clarification };
  } catch {
    return { needsWeb: false, publicQuery: null, clarification: null, malformed: true };
  }
}

/** True for explicit "where/how/open" product questions, not record comparisons. */
export function isNavigationIntent(message: string): boolean {
  return isRailNavigationQuestion(message);
}

/** Rail reports collected raw data only; goals and forecasts get a fixed boundary reply. */
export function isGoalOrPredictionQuestion(message: string): boolean {
  const english =
    /\b(?:goals?|targets?|predict|prediction|forecast|forecasted|projected|will .{0,40}(?:grow|rise|fall|drop|increase|decrease)|will\s+(?:our|my|the)\s+(?:sales|revenue|profit|income))\b|\b(?:set|met|meet|hit|achieve|reach)\b.{0,32}\b(?:goals?|targets?)\b/i.test(
      message,
    );
  const thai =
    /เป้าหมาย|คาดการณ์|พยากรณ์|คาดว่า|จะ(ขึ้น|ลง|โต|เพิ่ม|ลด)|ยอดขาย(?:ของเรา|เรา)?\s*จะ|บรรลุ/i.test(
      message,
    );
  return english || thai;
}

/** True when the turn asks about saved workspace records, not general product help. */
export function asksAboutWorkspaceRecords(message: string): boolean {
  const english =
    (/\b(my|our|we|i|me)\b/i.test(message) &&
      /\b(saved|save|profile|competitor|competitors|business|workspace|plan|compare|result|results|data|records?|items?)\b/i.test(
        message,
      )) ||
    /\b(saved record|business profile|workspace competitors?|recent jobs?|analysis revision)\b/i.test(
      message,
    );
  const thai = /ที่บันทึก|ข้อมูลธุรกิจ|คู่แข่ง|โปรไฟล์|พื้นที่ทำงาน|ข้อมูลดิบ|รายการที่เก็บ|แหล่งข่าว/.test(message);
  return english || thai;
}

/** Instant deterministic reply for unambiguous product navigation; no model call. */
export function navigationFastPathReply(message: string): NavigationReply | null {
  const dest = railMatchDestination(message);
  if (!dest) return null;
  const href = railHref(dest);
  const th = `เปิด${railBreadcrumb(dest.id, "th").join(" → ")}ได้ที่ ${href} — หน้านี้เป็นแบบอ่านรายการ ไม่มีการบันทึกข้อมูล`;
  const en = `Open ${railBreadcrumb(dest.id, "en").join(" → ")} at ${href}. The page opens without changing any data.`;
  return {
    dest,
    textTh: `${th}\n${breadcrumbLine(dest, "th")}`,
    textEn: `${en}\n${breadcrumbLine(dest, "en")}`,
  };
}

export function starterPromptHint(pathname: string, mode: "guest" | "member"): string {
  return railStarterChips(pathname, mode)
    .map((chip) => chip.promptEn)
    .join(" | ");
}

const REASONING_ANALYSIS_TRIGGERS = [
  "why",
  "compare",
  "insight",
  "meaning",
  "what does this mean",
  "what does it mean",
  "interpret",
  "explain why",
  "trend",
  "trends",
  "shift",
  "shifts",
  "outperform",
  "underperform",
  "ทำไม",
  "เปรียบเทียบ",
  "มีความหมายว่าอะไร",
  "แปลว่าอะไร",
  "ตีความ",
  "อธิบายว่าทำไม",
  "แนวโน้ม",
  "เปลี่ยนแปลง",
  "เหนือกว่า",
  "ด้อยกว่า",
];

const REASONING_RAW_DATA_TRIGGERS = [
  "how many",
  "count",
  "show me",
  "list",
  "latest",
  "most recent",
  "last check",
  "top terms",
  "competitor records",
  "have any",
  "any records",
  "มีกี่",
  "เท่าไหร่",
  "รายการล่าสุด",
  "ล่าสุด",
  "แสดงรายการ",
  "คำที่เจอบ่อย",
  "คู่แข่ง",
];

/** Dynamic reasoning effort for the SenseNova chat call, driven by message shape. */
export function reasoningEffortForMessage(text: string): "low" | "medium" | "high" {
  const message = text.trim().toLowerCase();
  if (message.length <= 3) return "low";
  if (REASONING_ANALYSIS_TRIGGERS.some((word) => message.includes(word))) return "high";
  if (REASONING_RAW_DATA_TRIGGERS.some((word) => message.includes(word))) return "low";
  return "medium";
}

/** Build a safe public search query enriched with non-secret Business Persona terms. */
export function buildPersonaPublicSearchQuery(
  message: string,
  publicPersona: PublicPersonaContext | null,
): string | null {
  const base = buildPublicSearchQuery(message);
  if (!publicPersona) return base;
  const anchor =
    publicPersona.competitors[0] ||
    publicPersona.watchTopics[0] ||
    publicPersona.products ||
    publicPersona.businessName;
  if (!anchor) return base;
  if (!base) return anchor.slice(0, 200);
  if (base.toLowerCase().includes(anchor.toLowerCase())) return base;
  const combined = `${anchor} ${base}`.trim();
  return combined.length > 200 ? combined.slice(0, 200).replace(/\s+\S*$/, "") : combined;
}
