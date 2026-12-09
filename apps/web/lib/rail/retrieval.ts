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

/** Web search was removed with Agent Reach: always fail closed, no job, no stored results. */
export async function searchPublicWeb(
  _query: string,
  _options: { timeoutMs?: number; now?: Date; signal?: AbortSignal } = {},
): Promise<PublicSearchResult> {
  return { status: "error" };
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
      /\b(saved|profile|competitor|competitors|business|workspace|plan|compare|result|results|data|records?|items?)\b/i.test(
        message,
      )) ||
    /\b(saved record|business profile|workspace competitors?|recent jobs?|analysis revision)\b/i.test(
      message,
    );
  const thai =
    /ที่บันทึก|ที่เราบันทึก|บันทึกอะไร|ข้อมูลธุรกิจ|คู่แข่ง|โปรไฟล์|พื้นที่ทำงาน|ข้อมูลดิบ|รายการที่เก็บ|แหล่งข่าว/.test(message);
  return english || thai;
}

export type RailTurnKind = "conversation" | "factual" | "action";

export type RailTurnRoute = {
  kind: RailTurnKind;
  intent: RailIntent;
  mixedOpener: boolean;
  priorUserMessage: string | null;
};

const RAIL_GREETING_EN =
  /^(?:hi+|hello+|hey+|hiya|howdy|yo|good morning|good afternoon|good evening|good day|greetings|sawadee|sawasdee|sawatdee|swasdee)\b[\s,.!;:—-]*/i;
const RAIL_GREETING_TH =
  /^(?:สวัสดี(?:ตอนเช้า|ตอนบ่าย|ตอนเย็น|ตอนค่ำ)?|หวัดดี|ทักทาย|ไฮ+|เฮ้+|เฮลโหล+|ฮัลโหล+)(?:\s*(?:นะคะ|นะครับ|ค่ะ|คะ|ครับ|คร้าบ|คับ|จ๊ะ|จ้า|ค่า))?[\s,.!;:]*/u;
const RAIL_SOCIAL_REST =
  /^(?:how are you|how'?s it going|what'?s up|what about you|nice to meet you|เป็นไงบ้าง|สบายดีไหม|วันนี้เป็นไงบ้าง|อยู่ไหม)(?:\s+(?:today|tonight|now))?(?:\s*(?:ค่ะ|ครับ|คะ|นะคะ|นะครับ))?[\s?.!]*$/iu;
const RAIL_SOCIAL_WHOLE =
  /^(?:thank(?:s| you)|thx|bye|goodbye|see you(?: later)?|ขอบคุณ(?:ค่ะ|ครับ|คะ)?|ขอบใจ(?:ค่ะ|ครับ)?|ลาก่อน|บ๊ายบาย)[\s!.]*$/i;
const RAIL_IMPERATIVE =
  /^(?:please\s+|kindly\s+)?(?:show|open|read|list|compare|get|tell me|give me|summarize|summarise|find|check|search|look up|write|draft|compose|create|rewrite|translate|shorten|verify|confirm|save|record|publish|fetch)\b/i;
const RAIL_IMPERATIVE_TH =
  /^(?:ช่วย|กรุณา)?(?:แสดง|เปิด|อ่าน|ดู|เปรียบเทียบ|สรุป|ค้นหา|เช็ค|เช็ก|หา|บอก|เขียน|ร่าง|แต่ง|แปล|ย่อ|บันทึก|สร้าง|เพิ่ม|ตรวจ|เผยแพร่|ยืนยัน)/;
// Leading search/check/find verbs alone are lookups, not tool authority: they
// route factual (below) so the evidence pipeline verifies or abstains. Only
// true write/execute workflows keep the action route here. Bare assent
// ("go ahead", "confirm", "do it", "ยืนยัน") is deliberately absent — without
// a future trusted exact approval token it must never expose Jarvis tools.
const RAIL_ACTION = /^(?:please\s+|kindly\s+)?(?:save|record|publish|sweep|collect)\b/i;
const RAIL_ACTION_TH = /^(?:ช่วย|กรุณา)?(?:บันทึก|เผยแพร่|กวาด)/;
const RAIL_RUN_WORKFLOW_EN =
  /^(?:please\s+|kindly\s+)?run\s+(?:a\s+|an\s+|the\s+)?(?:sweep|collection)\b/i;
// Bare assent whole-turns: blocked from continuation inheritance in
// routeRailTurn so history can never turn them into a factual/action turn.
const RAIL_BARE_ASSENT =
  /^(?:please\s+)?(?:go ahead|confirm|do it(?:\s+now)?|okay|ok|yes|ยืนยัน|ลงมือเลย)[\s!.]*$/iu;
// Explicit read-only workspace workflows: a leading search/find/check verb
// whose object is the workspace's own records still reaches the action loop.
const RAIL_WORKSPACE_SEARCH_EN =
  /^(?:please\s+|kindly\s+)?(?:search|find|look up|fetch|check)\b.{0,80}\b(?:workspace records|workspace items|saved records|saved items|our records|our saved records|our saved items)\b/i;
const RAIL_WORKSPACE_SEARCH_TH =
  /^(?:ช่วย|กรุณา)?(?:ค้นหา|หา|เช็ค|เช็ก|ตรวจ).{0,80}(?:พื้นที่ทำงาน|รายการที่บันทึก|ที่บันทึก|ข้อมูลที่บันทึก|บันทึกไว้)/;
// Explicit add/create to-do requests only: an imperative verb plus a todo/task
// object. Incidental mentions ("I want to create…", "create a caption") stay
// conversational or creative below.
const RAIL_TODO_ACTION_EN =
  /^(?:please\s+|kindly\s+)?(?:(?:can|could)\s+you\s+)?(?:add|create|make)\s+(?:a\s+|an\s+|the\s+)?(?:to[- ]?do|task|reminder)\b/i;
const RAIL_TODO_ACTION_TH = /^(?:ช่วย|กรุณา)?(?:สร้าง|เพิ่ม)\s*(?:รายการ|งาน|ทูดู|to[- ]?do|task)/;
// Generic Thai how-to/focus advice ("แนะนำวิธีคิดราคา…", "ควรโฟกัสอะไร").
// Checked only after concrete workspace clauses above, so advice grounded in
// saved figures stays factual.
const RAIL_GENERIC_ADVICE_TH = /แนะนำวิธี|วิธี(?:คิดราคา|ตั้งราคา|กำหนดราคา)|ควรโฟกัสอะไร/;
const RAIL_CREATIVE =
  /^(?:please\s+|kindly\s+)?(?:write|draft|compose|create|rewrite|translate|shorten)\b/i;
const RAIL_CREATIVE_TH = /^(?:ช่วย|กรุณา)?(?:เขียน|ร่าง|แต่ง|แปล|ย่อ)/;
const RAIL_CHAT = /^(?:can we chat|let's chat|just chat|want to chat|wanna chat)\b/i;
const RAIL_CHAT_TH = /^(?:คุยเล่น|คุยกันหน่อย|เม้าท์)/;
const RAIL_HYPO = /^(?:what if|imagine|suppose|hypothetically|if (?:i|we|my|our))\b/i;
const RAIL_HYPO_TH = /^(?:สมมติ|จินตนาการ|ลองนึกว่า|ถ้า(?:ฉัน|เรา|ราคา|ยอดขาย|โปรโมชัน|มัน).{0,60}จะ)/;
const RAIL_ADVICE = /\b(?:best way|ways to|how (?:can|do|should) i)\b|ทำอะไรดี|ไปไหนดี|กินอะไรดี/i;
// Anchored at the start, reusing the intent classifier's own word lists.
const RAIL_WEB_START = new RegExp(`^(?:${WEB_WORDS.source})`, "i");
const RAIL_TOPIC_START = new RegExp(
  `^(?:${PROFILE_WORDS.source}|${COMPETITOR_WORDS.source}|${USAGE_WORDS.source}|${PLAN_WORDS.source}|${JOB_WORDS.source}|${ITEMS_WORDS.source}|${ANALYSIS_WORDS.source})`,
  "i",
);

function stripRailGreeting(message: string): { rest: string; mixedOpener: boolean } {
  let rest = message.trim();
  let hadGreeting = false;
  for (let i = 0; i < 2; i++) {
    const next = rest.replace(RAIL_GREETING_EN, "").replace(RAIL_GREETING_TH, "").trim();
    if (next === rest) break;
    hadGreeting = true;
    rest = next;
  }
  return { rest, mixedOpener: hadGreeting && rest !== "" && !RAIL_SOCIAL_REST.test(rest) };
}

function isRailQuestion(rest: string): boolean {
  return (
    /\?/.test(rest) ||
    /^\s*(?:what|why|when|where|which|who|how|can|could|is|are|do|does|did|should|would)\b/i.test(
      rest,
    ) ||
    /อะไร|อย่างไร|ยังไง|ทำไม|ที่ไหน|เมื่อไร|เมื่อไหร่|กี่|เท่าไร|เท่าไหร่|ไหม|หรือเปล่า/.test(rest)
  );
}

function railLookupStart(rest: string): boolean {
  const stripped = rest
    .replace(
      /^(?:today'?s|this week|this month|latest|current|currently|now|tonight|tomorrow|yesterday)\s+/i,
      "",
    )
    .replace(/^(?:วันนี้|สัปดาห์นี้|เดือนนี้|ตอนนี้|ล่าสุด|ปัจจุบัน|พรุ่งนี้|เมื่อวาน)/, "")
    .trim();
  return (
    RAIL_WEB_START.test(stripped) ||
    RAIL_TOPIC_START.test(rest) ||
    rest.startsWith("รายการ") ||
    /^(?:latest|current|today'?s)\b/i.test(rest)
  );
}

function railIsActionRequest(message: string, rest: string): boolean {
  return (
    RAIL_TODO_ACTION_EN.test(rest) ||
    RAIL_TODO_ACTION_TH.test(rest) ||
    RAIL_WORKSPACE_SEARCH_EN.test(rest) ||
    RAIL_WORKSPACE_SEARCH_TH.test(rest) ||
    RAIL_RUN_WORKFLOW_EN.test(rest) ||
    RAIL_ACTION.test(rest) ||
    RAIL_ACTION_TH.test(rest) ||
    // Delegated Thai requests keep tool authority only for saving a record;
    // delegated public checks/searches belong to the factual pipeline.
    /(?:อยากให้|ต้องการให้).{0,24}บันทึก/.test(message) ||
    /บันทึก.{0,40}ให้หน่อย/.test(message)
  );
}

function railRoute(kind: RailTurnKind, intent: RailIntent, mixedOpener: boolean): RailTurnRoute {
  return { kind, intent, mixedOpener, priorUserMessage: null };
}

function routeRailCore(message: string, arithmeticHistory: RailTurn[] = []): RailTurnRoute {
  const intent = classifyRailIntent(message);
  const { rest, mixedOpener } = stripRailGreeting(message);
  if (isPublicOfferComparison(message)) return railRoute("factual", intent, mixedOpener);
  if (railIsActionRequest(message, rest)) return railRoute("action", intent, mixedOpener);
  if (isGoalOrPredictionQuestion(message)) return railRoute("conversation", intent, mixedOpener);

  const lookup = railLookupStart(rest);
  const shape =
    isRailQuestion(rest) || RAIL_IMPERATIVE.test(rest) || RAIL_IMPERATIVE_TH.test(rest) || lookup;
  const clauseVerb =
    /\b(?:compare|check|show|list|search|find|save|record|tell me)\b|เปรียบเทียบ|เช็ค|เช็ก|ค้นหา|แสดง|บันทึก|สรุป/.test(
      message,
    );
  const privateQuestion =
    isPrivateAccountOrWorkspaceQuestion(message) ||
    asksAboutWorkspaceRecords(message) ||
    asksForAccountSubscription(message);
  // Concrete private clauses win over social/creative/hypothetical framing below.
  if (privateQuestion && (shape || clauseVerb)) return railRoute("factual", intent, mixedOpener);
  if (rest === "" || RAIL_SOCIAL_REST.test(rest) || RAIL_SOCIAL_WHOLE.test(rest)) {
    return railRoute("conversation", intent, mixedOpener);
  }
  if (
    asksForPracticalGuidance(message) ||
    isConversationArithmeticQuestion(message, arithmeticHistory) ||
    RAIL_ADVICE.test(message) ||
    RAIL_GENERIC_ADVICE_TH.test(message)
  ) {
    return railRoute("conversation", intent, mixedOpener);
  }
  if (RAIL_HYPO.test(rest) || RAIL_HYPO_TH.test(rest)) {
    const factualEscape = clauseVerb && /(?:latest|current|actual|ล่าสุด|ปัจจุบัน)/i.test(message);
    return railRoute(factualEscape ? "factual" : "conversation", intent, mixedOpener);
  }
  const aggregate =
    /\bhow many\b|\btotal (?:view )?count\b|\bwhat is the total\b/i.test(message) ||
    /กี่(?:รายการ|ชิ้น|อัน|โพสต์|ข่าว|โฆษณา|แหล่ง)|ทั้งหมดกี่|รวมเท่าไร|รวมเท่าไหร่/.test(message);
  if (aggregate) return railRoute("factual", intent, mixedOpener);
  const withoutTime = message.replace(
    /\b(?:today|tonight|currently|current|now|this week|this month|latest|tomorrow|yesterday|right now|still)\b|วันนี้|ตอนนี้|ปัจจุบัน|สัปดาห์นี้|เดือนนี้|ล่าสุด|พรุ่งนี้|เมื่อวาน/gi,
    " ",
  );
  if (needsCurrentPublicFacts(message) && intent.wantsWeb && shape && WEB_WORDS.test(withoutTime)) {
    return railRoute("factual", intent, mixedOpener);
  }
  if (RAIL_CREATIVE.test(rest) || RAIL_CREATIVE_TH.test(rest)) {
    return railRoute("conversation", intent, mixedOpener);
  }
  if (RAIL_CHAT.test(rest) || RAIL_CHAT_TH.test(rest)) {
    return railRoute("conversation", intent, mixedOpener);
  }
  if (lookup) return railRoute("factual", intent, mixedOpener);
  // A time word alone ("today", "วันนี้") is not a web topic: small talk with
  // incidental "I/today" needs a real web word left after time words are cut.
  if (
    shape &&
    (intent.kind === "workspace" ||
      (intent.kind === "web" && !wantsWebOptOut(message) && WEB_WORDS.test(withoutTime)))
  ) {
    return railRoute("factual", intent, mixedOpener);
  }
  if (
    isNavigationIntent(message) ||
    /\btrendrail\b|\bfeature\b|\bwhat is\b|\bhow does\b|\bexplain\b|ฟีเจอร์|อธิบาย|ติดตามราคา/i.test(
      message,
    )
  ) {
    return railRoute("factual", intent, mixedOpener);
  }
  return railRoute("conversation", intent, mixedOpener);
}

function isAmbiguousContinuation(rest: string): boolean {
  if (!rest || rest.length > 80) return false;
  const marker =
    /^(?:and\b|then\b|also\b|what about|how about|วันนี้|พรุ่งนี้|เมื่อวาน|สัปดาห์นี้|เดือนนี้|ตอนนี้|แล้ว|อันนี้|อันนั้น)/i.test(
      rest,
    ) ||
    /\b(?:it|that|this|those|them|today|tomorrow|yesterday|now)\b/i.test(rest) ||
    /อันนี้|อันนั้น|นั่น|นี่|วันนี้|พรุ่งนี้|เมื่อวาน|สัปดาห์นี้/.test(rest);
  if (!marker) return false;
  const bareTime =
    /^(?:and\s+|then\s+|also\s+)?(?:today|tomorrow|yesterday|now|this week|this month)[\s?.!]*$/i.test(
      rest,
    ) ||
    /^(?:แล้ว\s*)?(?:วันนี้|พรุ่งนี้|เมื่อวาน|สัปดาห์นี้|เดือนนี้|ตอนนี้)(?:ล่ะ|ละ|ครับ|ค่ะ|คะ)?[\s?.!]*$/u.test(rest);
  return (
    bareTime || isRailQuestion(rest) || RAIL_IMPERATIVE.test(rest) || RAIL_IMPERATIVE_TH.test(rest)
  );
}

/**
 * Single pure routing policy for conversation vs factual vs action turns.
 * Reads only the last 4 user turns, and only to resolve an ambiguous
 * short continuation. Callers: planRailRetrieval and buildRailMessages —
 * branch on route.kind; reuse route.priorUserMessage on continuations.
 */
export function routeRailTurn(input: {
  message: string;
  history?: readonly { role: string; content: string }[];
}): RailTurnRoute {
  const userTurns = (input.history ?? []).filter((turn) => turn.role === "user").slice(-4);
  const arithmeticHistory: RailTurn[] = userTurns.map((turn) => ({
    role: "user",
    content: turn.content,
  }));
  const core = routeRailCore(input.message, arithmeticHistory);
  if (core.kind === "action") return core;
  const { rest } = stripRailGreeting(input.message);
  const blocked =
    rest === "" ||
    RAIL_BARE_ASSENT.test(rest) ||
    RAIL_SOCIAL_REST.test(rest) ||
    RAIL_SOCIAL_WHOLE.test(rest) ||
    RAIL_CREATIVE.test(rest) ||
    RAIL_CREATIVE_TH.test(rest) ||
    RAIL_CHAT.test(rest) ||
    RAIL_CHAT_TH.test(rest) ||
    RAIL_HYPO.test(rest) ||
    RAIL_HYPO_TH.test(rest) ||
    RAIL_ADVICE.test(input.message) ||
    RAIL_GENERIC_ADVICE_TH.test(input.message) ||
    asksForPracticalGuidance(input.message) ||
    isGoalOrPredictionQuestion(input.message) ||
    isConversationArithmeticQuestion(input.message, arithmeticHistory);
  if (blocked || !isAmbiguousContinuation(rest)) return core;
  for (let i = userTurns.length - 1; i >= 0; i--) {
    const priorMessage = userTurns[i].content;
    const prior = routeRailCore(priorMessage);
    // Only a factual prior may be inherited by a short continuation. An
    // action prior never lends tool authority to a follow-up turn.
    if (prior.kind === "factual") {
      return { ...prior, mixedOpener: core.mixedOpener, priorUserMessage: priorMessage };
    }
    if (prior.kind === "action") break;
    const priorRest = stripRailGreeting(priorMessage).rest;
    if (RAIL_SOCIAL_REST.test(priorRest) || isAmbiguousContinuation(priorRest)) continue;
    break;
  }
  return core;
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
