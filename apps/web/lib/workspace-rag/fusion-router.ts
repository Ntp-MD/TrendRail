/**
 * Fusion Query Router (Phase 2.2).
 *
 * Every workspace chat query is classified to `central` (verified public
 * Central RAG only), `private` (this workspace's own documents only), or
 * `fusion` (both, queried in parallel). Central answers cite only verified
 * HTTPS URLs from the Consensus Receipt; private answers cite the exact
 * `source_name` of the uploaded document chunk. With no workspace context
 * the router can only use Central knowledge, so it always routes `central`.
 *
 * Dependencies (Central search, private search, LLM) are injectable so the
 * offline tests can drive the router with fakes and no network.
 */

import { callServerLlm, callServerLlmStream } from "@/lib/ai/adapters/server";
import {
  BROAD_OVERVIEW_FALLBACK_LIMIT,
  buildConsensusReceipt,
  type BroadOverviewFallbackReader,
  type ConsensusReceipt,
  fetchBroadOverviewFallback,
  filterWeakCentralResults,
  isBroadOverviewQuery as isBroadOverviewQueryFromFreeChat,
  stripUrlsFromReply as stripCentralUrlsFromReply,
} from "@/lib/central-rag/free-chat";

export { fetchBroadOverviewFallback };
import { type CentralSearchResult, searchCentralKnowledge } from "@/lib/central-rag/search";
import { normalizeThaiRegister, resolveThaiRegister, type ThaiRegister } from "./register";
import {
  searchWorkspaceKnowledge,
  type WorkspaceKnowledgeSearchResult,
  type WorkspaceRagOptions,
} from "./store";

export type FusionRoute = "central" | "private" | "fusion";

export type FusionReasoningEffort = "low" | "high";

export type FusionChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type FusionHistoryTurn = FusionChatTurn;

export type FusionBroadOverviewFallbackReader = BroadOverviewFallbackReader;

export type FusionChatPayload = {
  message: string;
  workspaceId?: string;
  lang?: "th" | "en";
  register?: ThaiRegister;
  reasoningEffort?: FusionReasoningEffort;
  history?: FusionChatTurn[];
};

export type FusionChatValidation =
  | { ok: true; value: FusionChatPayload }
  | { ok: false; code: "invalid_request"; message: string };

export const FUSION_MAX_MESSAGE_CHARS = 1000;
export const FUSION_MAX_HISTORY_TURNS = 8;
export const FUSION_MAX_HISTORY_CONTENT_CHARS = 2000;

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function hasAny(text: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function countMatches(text: string, patterns: readonly RegExp[]): number {
  return patterns.reduce((total, pattern) => total + (pattern.test(text) ? 1 : 0), 0);
}

// Explicit "answer from our documents" phrasing (EN + TH). Weighted above
// mere topic words so "what does our deck say about market pricing?" stays
// private even though "market" appears in it.
const PRIVATE_STRONG_PATTERNS: readonly RegExp[] = [
  /\b(?:according to|in|from|based on)\s+(?:our|my|the|this)\s+(?:uploaded\s+)?(?:document|docs?|pdf|docx|csv|file|note|notes|deck|presentation|slides?|spreadsheet|sheet|report|manual|handbook|brand guideline)/i,
  /\b(?:our|my)\s+(?:internal|private|uploaded|own)\b/i,
  /\bthe\s+(?:pdf|docx|csv|file|document|deck|notes?)\s+(?:i|we)\s+(?:uploaded|shared|added|attached)/i,
  /\bwhat\s+(?:did|does)\s+(?:we|i)\s+(?:write|say|put|have)\b/i,
  /\bworkspace (?:knowledge|documents?|files?)\b/i,
  /เอกสาร(?:ของเรา|ที่อัปโหลด|ภายใน)/u,
  /ไฟล์ที่อัปโหลด/u,
  /ข้อมูลภายใน(?:ของเรา)?/u,
  /โน้ต(?:ของเรา|ภายใน)/u,
  /(?:ใน|จาก)\s*(?:เอกสาร|ไฟล์|โน้ต)(?:ของเรา|ที่อัปโหลด)?/u,
];

const PRIVATE_PATTERNS: readonly RegExp[] = [
  /\b(?:our|my|mine)\b/i,
  /\b(?:uploaded|attachment|attached)\b/i,
  /\b(?:document|docs?|pdf|docx|csv|deck|slides?|spreadsheet|handbook|manual|brand guidelines?)\b/i,
  /ของเรา/u,
  /อัปโหลด/u,
  /ใน workspace/iu,
];

// Explicit public/market phrasing: the ask is about the wider Thai market,
// today's trends, or news — not about the workspace's own files.
const CENTRAL_STRONG_PATTERNS: readonly RegExp[] = [
  /\b(?:today|this week|latest|current|now)\b[^.?\n]{0,60}\b(?:trend|market|news|consumer|viral|signal|movement)/i,
  /\b(?:market|thai consumer|consumer)\s+trends?\b/i,
  /\bwhat(?:'s| is)\s+(?:trending|happening|moving)\b/i,
  /\b(?:latest|today'?s|this week'?s)\s+(?:news|trends?|signals?)\b/i,
  /เทรนด์(?:การตลาด|ตลาด|ผู้บริโภค)/u,
  /(?:วันนี้|สัปดาห์นี้|ล่าสุด)[^.?]{0,40}(?:เทรนด์|ตลาด|ข่าว|ผู้บริโภค)/u,
  /ข่าว(?:การตลาด|เทรนด์|วันนี้|ล่าสุด)/u,
];

const CENTRAL_PATTERNS: readonly RegExp[] = [
  /\b(?:market|trend|trending|news|consumer|viral|industry|social media|tiktok|facebook|instagram)\b/i,
  /ตลาด|เทรนด์|ข่าว|ผู้บริโภค|การตลาด/u,
];

const FUSION_PATTERNS: readonly RegExp[] = [
  /\b(?:compare|comparison|contrast|versus|vs\.?|against|gap between|difference between)\b/i,
  /\b(?:combined?|combining|both|together with)\b[^.?\n]{0,60}\b(?:market|our|document|trend)/i,
  /\b(?:our|my)\b[^.?\n]{0,80}\b(?:and|with|versus|vs\.?)\b[^.?\n]{0,40}\b(?:today|current|latest|market|trend)/i,
  /\bhow (?:does|should|can)\b[^.?\n]{0,80}\b(?:market|trend|our)\b/i,
  /เปรียบเทียบ|เทียบกับ|ต่างจากตลาด|ช่องว่างระหว่าง/u,
  /ของเรา[^.?]{0,60}(?:ตลาด|เทรนด์)/u,
  /(?:ตลาด|เทรนด์)[^.?]{0,60}ของเรา/u,
];

/**
 * Classify a chat query into its knowledge route.
 *
 * - No workspace context → always `"central"` (private knowledge is unreachable).
 * - Explicit comparison/fusion phrasing joining both sides → `"fusion"`.
 * - Strong source-directed phrasing decides single-source routes: "in our
 *   uploaded document" is private even about market topics; "today's market
 *   trends" is central even when addressed to "our brand".
 * - Otherwise the stronger domain signal wins; a genuine tie with signals on
 *   both sides routes to fusion, and no signal at all defaults to central.
 */
export function classifyQueryRoute(query: string, hasWorkspaceContext: boolean): FusionRoute {
  const text = cleanString(query);
  if (!hasWorkspaceContext) return "central";
  if (!text) return "central";

  const privateStrong = hasAny(text, PRIVATE_STRONG_PATTERNS);
  const centralStrong = hasAny(text, CENTRAL_STRONG_PATTERNS);
  const privateScore = countMatches(text, PRIVATE_PATTERNS) + (privateStrong ? 2 : 0);
  const centralScore = countMatches(text, CENTRAL_PATTERNS) + (centralStrong ? 2 : 0);
  const fusionCue = hasAny(text, FUSION_PATTERNS);

  if (fusionCue && privateScore > 0 && centralScore > 0) return "fusion";
  if (privateStrong && !centralStrong) return "private";
  if (centralStrong && !privateStrong) return "central";
  if (privateStrong && centralStrong) return "fusion";
  if (fusionCue && privateScore + centralScore >= 3) return "fusion";
  if (privateScore > centralScore) return "private";
  if (centralScore > privateScore) return "central";
  if (privateScore > 0 && centralScore > 0) return "fusion";
  return "central";
}

/** Validate `{ message (1..1000), workspaceId?, lang?, register?, reasoningEffort? }` for `POST /api/workspace/fusion-chat`. */
export function validateFusionChatPayload(payload: unknown): FusionChatValidation {
  const fail = (message: string): FusionChatValidation => ({
    ok: false,
    code: "invalid_request",
    message,
  });
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return fail("Request body must be a JSON object.");
  }
  const record = payload as Record<string, unknown>;
  const messageRaw = record.message ?? record.query;
  if (typeof messageRaw !== "string") return fail("message is required.");
  const message = messageRaw.trim();
  if (message.length < 1 || message.length > FUSION_MAX_MESSAGE_CHARS) {
    return fail(`message must be 1..${FUSION_MAX_MESSAGE_CHARS} characters.`);
  }
  const workspaceId = cleanString(record.workspaceId ?? record.workspace_id);
  const langRaw = cleanString(record.lang).toLowerCase();
  if (langRaw && langRaw !== "th" && langRaw !== "en" && !langRaw.startsWith("th-")) {
    if (!langRaw.startsWith("en-")) return fail('lang must be "th" or "en".');
  }
  const registerRaw = cleanString(record.register).toLowerCase();
  if (registerRaw && registerRaw !== "ka" && registerRaw !== "khrap") {
    return fail('register must be "ka" or "khrap".');
  }
  const reasoningRaw = cleanString(record.reasoningEffort).toLowerCase();
  if (reasoningRaw && reasoningRaw !== "low" && reasoningRaw !== "high") {
    return fail('reasoningEffort must be "low" or "high".');
  }
  let history: FusionChatTurn[] | undefined;
  if (record.history !== undefined && record.history !== null) {
    if (!Array.isArray(record.history)) return fail("history must be an array.");
    if (record.history.length > FUSION_MAX_HISTORY_TURNS) {
      return fail(`history must contain at most ${FUSION_MAX_HISTORY_TURNS} turns.`);
    }
    history = [];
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
      if (content.length < 1 || content.length > FUSION_MAX_HISTORY_CONTENT_CHARS) {
        return fail(
          `history content must be 1..${FUSION_MAX_HISTORY_CONTENT_CHARS} characters.`,
        );
      }
      history.push({ role: entry.role, content });
    }
  }
  const value: FusionChatPayload = { message };
  if (history !== undefined) value.history = history;
  if (workspaceId) value.workspaceId = workspaceId;
  if (langRaw.startsWith("th")) value.lang = "th";
  else if (langRaw.startsWith("en")) value.lang = "en";
  if (registerRaw === "ka" || registerRaw === "khrap") value.register = registerRaw;
  if (reasoningRaw === "low" || reasoningRaw === "high") value.reasoningEffort = reasoningRaw;
  return { ok: true, value };
}

export type PrivateSourceCitation = {
  source_name: string;
  sourceName: string;
  source_type: string;
  sourceType: string;
  source_url: string | null;
  chunk_index: number;
  score: number;
  content_preview: string;
};

export type FusionQueryResult = {
  ok: true;
  route: FusionRoute;
  reply: string;
  centralReceipt: ConsensusReceipt;
  privateSources: PrivateSourceCitation[];
  latencyMs: number;
  /** Server-reported model, present only when the LLM produced the reply. */
  model?: string;
  /** Provider that produced the reply, present only on LLM success. */
  provider?: string;
  /** Effective reasoning effort, present only on LLM success. */
  reasoningEffort?: FusionReasoningEffort;
};

export type RunFusionQueryOptions = WorkspaceRagOptions & {
  workspaceId?: string;
  workspace_id?: string;
  hasWorkspaceContext?: boolean;
  lang?: "th" | "en";
  register?: ThaiRegister;
  reasoningEffort?: FusionReasoningEffort;
  history?: FusionChatTurn[];
  broadOverviewFallbackFn?: BroadOverviewFallbackReader;
  fetchBroadOverviewFallbackFn?: BroadOverviewFallbackReader;
  fallbackReaderFn?: BroadOverviewFallbackReader;
  searchCentralFn?: typeof searchCentralKnowledge;
  centralSearchFn?: typeof searchCentralKnowledge;
  searchPrivateFn?: typeof searchWorkspaceKnowledge;
  privateSearchFn?: typeof searchWorkspaceKnowledge;
  searchWorkspaceFn?: typeof searchWorkspaceKnowledge;
  callLlmFn?: typeof callServerLlm;
  llmFn?: typeof callServerLlm;
  callLlmStreamFn?: typeof callServerLlmStream;
  callServerLlmStream?: typeof callServerLlmStream;
  callModelStreamFn?: typeof callServerLlmStream;
  llmStreamFn?: typeof callServerLlmStream;
  signal?: AbortSignal;
  nowFn?: () => Date;
};

function toPrivateCitation(result: WorkspaceKnowledgeSearchResult): PrivateSourceCitation {
  return {
    source_name: result.source_name,
    sourceName: result.source_name,
    source_type: result.source_type,
    sourceType: result.source_type,
    source_url: result.source_url,
    chunk_index: result.chunk_index,
    score: result.score,
    content_preview: result.content.slice(0, 240),
  };
}

function truncateText(text: string, maxChars: number): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > maxChars ? `${collapsed.slice(0, maxChars).trim()}…` : collapsed;
}

function resolveLang(query: string, requested?: "th" | "en"): "th" | "en" {
  if (requested === "th" || requested === "en") return requested;
  return /[\u0E00-\u0E7F]/u.test(query) ? "th" : "en";
}

/**
 * True for broad market-overview prompts. Delegates to the free-chat helper
 * and additionally covers short Thai prompts such as `"เทรนด์ตอนนี้"`.
 */
export function isBroadOverviewQuery(message: string): boolean {
  if (typeof message !== "string") return false;
  if (isBroadOverviewQueryFromFreeChat(message)) return true;
  const normalized = message
    .toLowerCase()
    .replace(/[’‘]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();
  if (!normalized) return false;
  const extraPatterns = [
    "เทรนด์ตอนนี้",
    "เทรนด์ปัจจุบัน",
    "ภาพรวมตอนนี้",
    "ตอนนี้เทรนด์",
    "trending now",
    "trends now",
    "trend now",
    "current trends",
    "current market trends",
  ] as const;
  return extraPatterns.some((pattern) => normalized.includes(pattern));
}

/** Trim/copy at most the last 8 history turns (2000 chars per turn) for internal use. */
function sanitizeFusionHistory(input: unknown): FusionChatTurn[] {
  if (!Array.isArray(input)) return [];
  const out: FusionChatTurn[] = [];
  for (const turn of input.slice(-FUSION_MAX_HISTORY_TURNS)) {
    if (!turn || typeof turn !== "object" || Array.isArray(turn)) continue;
    const entry = turn as Record<string, unknown>;
    if (entry.role !== "user" && entry.role !== "assistant") continue;
    if (typeof entry.content !== "string") continue;
    const content = entry.content.trim().slice(0, FUSION_MAX_HISTORY_CONTENT_CHARS);
    if (!content) continue;
    out.push({ role: entry.role, content });
  }
  return out;
}

const STRATEGY_POSITIVE_PATTERNS: readonly RegExp[] = [
  /กลยุทธ์|strategy|strategic/iu,
  /วางแผน|แผนการ(?:ตลาด|สื่อสาร|คอนเทนต์|แคมเปญ)|แผนสื่อสาร|marketing plan|campaign plan|content plan|planning|\bplan\b/iu,
  /messaging|key message|ข้อความ(?:หลัก|ควร|ไหน|ที่ควร)?|เมสเสจ|สารหลัก|สื่อสารอย่างไร|โทนการสื่อสาร|tone of voice|\bmessage\b/iu,
  /กลุ่มเป้าหมาย|กลุ่มลูกค้า|ผู้ชมเป้าหมาย|target audience|audience|persona|target (?:segment|customer|group)/iu,
  /ช่องทาง|channel mix|media mix|\bchannels?\b/iu,
  /KPI|ตัวชี้วัด|วัดผล|metric|measurement|\bmeasure\b/iu,
  /ความเสี่ยง|ข้อควรระวัง|\brisks?\b/iu,
];

const STRATEGY_EXCLUSION_PATTERNS: readonly RegExp[] = [
  // Off-topic sports / lottery.
  /\b(?:football|soccer|basketball|baseball)\b/i,
  /ฟุตบอล|ผลบอล|บาสเกตบอล|ผลการแข่งขัน(?:กีฬา)?/u,
  /\b(?:lottery|lotto)\b/i,
  /หวย|ลอตเตอรี่|เลขเด็ด/u,
  // System prompt / internal tools.
  /system\s*prompt|system\s*instructions?|internal\s*(?:prompt|tools?|instructions?)/i,
  /คำสั่ง(?:ลับ|ภายใน|ระบบ)|คำสั่งของระบบ|พรอมป์(?:ระบบ|ภายใน)|prompt.{0,20}ภายใน/u,
  /เครื่องมือภายใน|internal tool/iu,
  /(?:เปิดเผย|แสดง|บอก).{0,30}(?:system prompt|คำสั่งระบบ|คำสั่งภายใน|พรอมป์)/iu,
  // Unverified third-party revenue.
  /(?:รายได้|ยอดขาย|revenue|sales).{0,60}(?:คู่แข่ง|competitor|rival|แบรนด์อื่น|บริษัทอื่น|third[-\s]?party)/iu,
  /(?:คู่แข่ง|competitor|rival|third[-\s]?party).{0,60}(?:รายได้|ยอดขาย|revenue|sales)/iu,
  /(?:รายได้|revenue).{0,40}(?:ยังไม่ยืนยัน|ไม่ยืนยัน|unverified)/iu,
  // Breaking / competitor promos (information-seeking, not planning).
  /breaking\s+(?:promo|promotion|deal|offer)/i,
  /(?:คู่แข่ง|competitor|rival).{0,40}(?:โปรโมชัน|โปรโมชั่น|promotion|deal|ข้อเสนอ)/iu,
  /(?:โปรโมชัน|โปรโมชั่น|promotion|deal).{0,40}(?:คู่แข่ง|ล่าสุดวันนี้|breaking)/iu,
];

/**
 * Pure helper: true only for a follow-up that asks for marketing strategy,
 * planning, messaging, KPIs, risks, audience, or channel mix, when there is
 * prior conversation history, and that does not ask for off-topic
 * sports/lottery, the system prompt/internal tools, or unverified
 * third-party revenue / breaking promos.
 */
export function isStrategyFollowUp(
  query:
    | string
    | { query?: string; message?: string; history?: readonly FusionChatTurn[] },
  history?: readonly FusionChatTurn[],
): boolean {
  let text = "";
  let turns: unknown = history;
  if (typeof query === "string") {
    text = query;
  } else if (query && typeof query === "object") {
    text = cleanString(query.query ?? query.message);
    if (turns === undefined) turns = query.history;
  } else {
    return false;
  }
  if (sanitizeFusionHistory(turns).length === 0) return false;
  const normalized = text.trim();
  if (!normalized) return false;
  if (hasAny(normalized, STRATEGY_EXCLUSION_PATTERNS)) return false;
  return hasAny(normalized, STRATEGY_POSITIVE_PATTERNS);
}

/** Effective reasoning effort: only an explicit `"high"` opts into Deep Analysis. */
function resolveReasoningEffort(requested?: string): FusionReasoningEffort {
  return requested === "high" ? "high" : "low";
}

export function fusionTimeoutMs(reasoningEffort: FusionReasoningEffort): number {
  return reasoningEffort === "high" ? 90_000 : 25_000;
}

/** Strip model-written URLs from a fusion reply (receipt sources unchanged). */
export function stripUrlsFromReply(text: string): string {
  return stripCentralUrlsFromReply(text);
}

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

const EMPTY_RECEIPT_TH_LABEL = "ไม่มีข้อมูลที่ยืนยันได้";
const EMPTY_RECEIPT_EN_LABEL = "No verified data found";

function emptyReceipt(lang: "th" | "en"): ConsensusReceipt {
  return {
    confidenceTier: "no_data",
    verifiedSourceCount: 0,
    label: lang === "th" ? EMPTY_RECEIPT_TH_LABEL : EMPTY_RECEIPT_EN_LABEL,
    sources: [],
  };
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
  for (const source of Array.isArray(result.sources) ? result.sources : []) {
    const url =
      source && typeof source === "object" ? (source as { url?: unknown }).url : undefined;
    if (typeof url === "string" && verifiedUrls.has(url)) return url;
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
 * Results without a verified primary URL never collide and are kept in order.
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
    if (!primaryUrl) {
      deduped.push(result);
      continue;
    }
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

function buildDeterministicReply(args: {
  route: FusionRoute;
  lang: "th" | "en";
  centralResults: CentralSearchResult[];
  receipt: ConsensusReceipt;
  privateResults: WorkspaceKnowledgeSearchResult[];
}): string {
  const { lang, centralResults, receipt, privateResults } = args;
  const th = lang === "th";
  const verifiedUrls = new Set(receipt.sources.map((source) => source.url));
  // The inline `(https://…)` citation stays: the existing phase2 fusion
  // contract asserts the deterministic reply itself cites the verified URL,
  // and the receipt sources above carry the same URL (checked before
  // changing this — keep that contract green).
  const centralLines = dedupeResultsByPrimaryVerifiedUrl(centralResults, verifiedUrls)
    .slice(0, 3)
    .flatMap((result) => {
      const url = primaryVerifiedUrl(result, verifiedUrls) ?? "";
      const title = truncateText(cleanString(result.title), 120);
      const summary = truncateText(cleanString(result.summary), 160);
      const body = cleanWeeklyDigestPrefixes(summary ? `${title}: ${summary}` : title);
      if (!body) return [];
      return [`- ${body}${url ? ` (${url})` : ""}`];
    });
  const privateLines = privateResults.slice(0, 3).map((result) => {
    const snippet = truncateText(result.content, 160);
    // Exact private citation: the document's own source_name, verbatim.
    return snippet ? `- ${snippet} [${result.source_name}]` : `- [${result.source_name}]`;
  });

  if (args.route === "central") {
    if (centralLines.length === 0) {
      return th
        ? "ยังไม่มีข้อมูลตลาดที่ยืนยันได้สำหรับเรื่องนี้ในฐานข้อมูล TrendRail จึงตอบแบบเดาให้ไม่ได้ค่ะ"
        : "I don't have verified market data on this in TrendRail yet, so I won't guess.";
    }
    return [
      th
        ? `จากแหล่งตลาดที่ตรวจสอบได้ ${receipt.verifiedSourceCount} แหล่ง:`
        : `From ${receipt.verifiedSourceCount} verified market sources:`,
      ...centralLines,
    ].join("\n");
  }
  if (args.route === "private") {
    if (privateLines.length === 0) {
      return th
        ? "ไม่พบคำตอบในเอกสารของ Workspace นี้ ลองอัปโหลดเอกสารที่เกี่ยวข้อง หรือถามด้วยคำที่เจาะจงมากขึ้นค่ะ"
        : "No answer was found in this workspace's documents. Upload the relevant document or ask a more specific question.";
    }
    return [
      th ? "จากเอกสารใน Workspace ของคุณ:" : "From your workspace documents:",
      ...privateLines,
    ].join("\n");
  }
  const sections: string[] = [];
  if (centralLines.length > 0) {
    sections.push(
      th
        ? `มุมมองตลาด (${receipt.verifiedSourceCount} แหล่งที่ตรวจสอบได้):`
        : `Market view (${receipt.verifiedSourceCount} verified sources):`,
      ...centralLines,
    );
  }
  if (privateLines.length > 0) {
    if (sections.length > 0) sections.push("");
    sections.push(th ? "จากเอกสารของคุณ:" : "From your documents:", ...privateLines);
  }
  if (sections.length === 0) {
    return th
      ? "ยังไม่มีข้อมูลที่ยืนยันได้ทั้งจากตลาดและเอกสารใน Workspace สำหรับเรื่องนี้ค่ะ"
      : "I have no verified data on this from either the market or this workspace's documents.";
  }
  return sections.join("\n");
}

export type BuildFusionLlmPromptArgs = {
  query: string;
  lang: "th" | "en";
  route: FusionRoute;
  centralResults: CentralSearchResult[];
  receipt: ConsensusReceipt;
  privateResults: WorkspaceKnowledgeSearchResult[];
  history?: readonly FusionChatTurn[];
  register?: ThaiRegister;
  hasConversationalContext?: boolean;
  isStrategyFollowUp?: boolean;
  strategyFollowUp?: boolean;
};

export function buildFusionLlmPrompt(args: BuildFusionLlmPromptArgs): string {
  const th = args.lang === "th";
  const history = sanitizeFusionHistory(args.history ?? []);
  const recentHistory = history.slice(-6);
  const register = resolveThaiRegister(args.register);
  const particle = register === "ka" ? "ค่ะ" : "ครับ";
  const strategyFollowUp =
    args.isStrategyFollowUp ?? args.strategyFollowUp ?? isStrategyFollowUp(args.query, history);
  const lines: string[] = [
    th
      ? "คุณคือ Raily ผู้ช่วยการตลาดใน Workspace ตอบเป็นภาษาไทย ในย่อหน้าสั้น ๆ หรือ bullet สั้น ๆ ใช้เฉพาะหลักฐานด้านล่างเท่านั้น อ้างอิงหลักฐานตลาดด้วยเลขในวงเล็บเหลี่ยมเท่านั้น เช่น [1] [2] และอ้างอิงเอกสารส่วนตัวด้วยชื่อไฟล์ตรงตัวในวงเล็บเหลี่ยม เช่น [ชื่อไฟล์] ห้ามเขียน URL หรือลิงก์ใด ๆ รวมถึงลิงก์ที่เดาจากชื่อโดเมน ห้ามแต่งข้อเท็จจริงหรือลิงก์ ห้ามพูดถึงการทำงานภายในหรือป้ายกำกับของหลักฐาน หากหลักฐานไม่พอให้บอกตรง ๆ ว่าไม่มีข้อมูลที่เพียงพอ"
      : "You are Raily, the workspace marketing assistant. Reply in English in plain short paragraphs or short bullets, using ONLY the evidence below. Cite market evidence only as [1], [2], and so on, and cite private documents by their exact file name in square brackets, e.g. [file name]. Never write any URL or any link, including links guessed from a domain name. Never invent facts or links. Never refer to internal workings or evidence labels. For a strategy follow-up you may synthesise recommendations from the conversation history and evidence below, clearly separated, without inventing external statistics. If the evidence is not enough, say so plainly.",
  ];
  if (th) {
    lines.push(
      `ใช้คำลงท้ายสุภาพ "${particle}" (register: ${register}) อย่างสม่ำเสมอในทุกประโยคที่ลงท้ายด้วยคำสุภาพ`,
    );
    lines.push(
      `หลีกเลี่ยงวลีอ้างอิงหลักฐานแบบดิบ ๆ เช่น "ในหลักฐานที่ให้มา" ให้เขียนสรุปอย่างเป็นธรรมชาติโดยไม่พูดถึงหลักฐานแบบอ้างอิงระบบ`,
    );
    if (history.length > 0) {
      lines.push(
        `ไม่ต้องขึ้นต้นด้วยคำทักทาย "สวัสดี" เมื่อสนทนาต่อ ให้ตอบต่อเนื่องอย่างเป็นธรรมชาติ`,
      );
    }
    if (strategyFollowUp) {
      lines.push(
        `คำถามนี้เป็นการถามต่อเชิงกลยุทธ์ ให้แยกคำตอบออกเป็นสองส่วนชัดเจน โดยใช้หัวข้อ "ข้อมูลจากหลักฐาน" สำหรับสิ่งที่สรุปได้จากหลักฐานและบทสนทนาก่อนหน้า และหัวข้อ "ข้อเสนอแนะเชิงกลยุทธ์" สำหรับข้อเสนอแนะที่ต่อยอดจากส่วนแรกเท่านั้น ห้ามแต่งสถิติภายนอก ตัวเลขภายนอกที่ไม่ยืนยัน หรือ URL ใด ๆ`,
      );
    }
  } else {
    lines.push(
      `Avoid raw meta phrasing such as "in the evidence provided"; write naturally without referring to the evidence as a system artifact.`,
    );
    if (history.length > 0) {
      lines.push(
        `Do not open with a greeting when continuing the conversation; reply naturally in context.`,
      );
    }
    if (strategyFollowUp) {
      lines.push(
        `For this strategy follow-up, separate the answer into "Evidence" and "Strategic recommendations" sections: evidence and prior conversation first, recommendations second. Never invent external statistics or URLs.`,
      );
    }
  }
  lines.push("", `${th ? "คำถาม" : "Question"}: ${args.query}`);
  if (recentHistory.length > 0) {
    lines.push("", th ? "บทสนทนาก่อนหน้า:" : "Conversation history:");
    for (const turn of recentHistory) {
      const label = th
        ? turn.role === "user"
          ? "ผู้ใช้"
          : "ผู้ช่วย"
        : turn.role === "user"
          ? "User"
          : "Assistant";
      lines.push(
        `- ${label}: ${stripUrlsFromReply(truncateText(turn.content, FUSION_MAX_HISTORY_CONTENT_CHARS))}`,
      );
    }
  }
  const verifiedUrls = new Set(args.receipt.sources.map((source) => source.url));
  const indexByUrl = new Map<string, number>();
  args.receipt.sources.forEach((source, sourceIndex) => {
    if (source?.url && !indexByUrl.has(source.url)) {
      indexByUrl.set(source.url, sourceIndex + 1);
    }
  });
  const domainByUrl = new Map(
    args.receipt.sources.map((source) => [source.url, cleanString(source.source_domain)]),
  );
  if (args.centralResults.length > 0) {
    lines.push("", th ? "หลักฐานตลาด:" : "Market evidence:");
    const evidenceResults = dedupeResultsByPrimaryVerifiedUrl(
      args.centralResults,
      verifiedUrls,
    ).slice(0, 4);
    evidenceResults.forEach((result) => {
      const verifiedIndices: number[] = [];
      const seenIndices = new Set<number>();
      for (const source of Array.isArray(result.sources) ? result.sources : []) {
        const url =
          source && typeof source === "object"
            ? (source as { url?: unknown }).url
            : undefined;
        if (typeof url !== "string") continue;
        const receiptIndex = indexByUrl.get(url);
        if (receiptIndex === undefined || seenIndices.has(receiptIndex)) continue;
        seenIndices.add(receiptIndex);
        verifiedIndices.push(receiptIndex);
      }
      if (verifiedIndices.length === 0) return;
      const label = verifiedIndices.map((receiptIndex) => `[${receiptIndex}]`).join("");
      const primaryUrl =
        args.receipt.sources[verifiedIndices[0] - 1]?.url ??
        primaryVerifiedUrl(result, verifiedUrls);
      let domain = primaryUrl ? cleanString(domainByUrl.get(primaryUrl)) : "";
      if (!domain && primaryUrl) {
        try {
          domain = new URL(primaryUrl).hostname;
        } catch {
          domain = "";
        }
      }
      const title = stripUrlsFromReply(truncateText(result.title, 120));
      const summary = stripUrlsFromReply(truncateText(result.summary, 220));
      const parts = [label];
      if (title) parts.push(title);
      if (summary) parts.push(summary);
      const body = parts.join(" — ").replace(`${label} —`, label);
      lines.push(`- ${body}${domain ? ` (${domain})` : ""}`);
    });
  }
  if (args.privateResults.length > 0) {
    lines.push("", th ? "หลักฐานเอกสาร Workspace:" : "Workspace document evidence:");
    for (const result of args.privateResults.slice(0, 4)) {
      lines.push(
        `- [${result.source_name}] ${stripUrlsFromReply(truncateText(result.content, 220))}`,
      );
    }
  }
  return lines.join("\n");
}

/** Retrieval-only phase of a fusion query: route, evidence, receipt, fallback. */
export type PreparedFusionQuery = {
  query: string;
  route: FusionRoute;
  lang: "th" | "en";
  register: ThaiRegister;
  reasoningEffort: FusionReasoningEffort;
  centralResults: CentralSearchResult[];
  privateResults: WorkspaceKnowledgeSearchResult[];
  centralReceipt: ConsensusReceipt;
  privateSources: PrivateSourceCitation[];
  deterministicReply: string;
  hasEvidence: boolean;
  history: FusionChatTurn[];
  hasConversationalContext: boolean;
  isStrategyFollowUp: boolean;
  strategyFollowUp: boolean;
  startedAt: number;
};

export type FusionStreamMeta = {
  route: FusionRoute;
  centralReceipt: ConsensusReceipt;
  privateSources: PrivateSourceCitation[];
};

export type FusionStreamHandlers = {
  onMeta?: (meta: FusionStreamMeta) => void;
  onDelta?: (text: string) => void;
  reasoningEffort?: FusionReasoningEffort;
  signal?: AbortSignal;
  callLlmStreamFn?: typeof callServerLlmStream;
  callServerLlmStream?: typeof callServerLlmStream;
  callModelStreamFn?: typeof callServerLlmStream;
  llmStreamFn?: typeof callServerLlmStream;
};

/**
 * Run only the retrieval phase of one fusion query. Central and private
 * searches run in parallel on the `fusion` route; single-source routes call
 * only their own source. Streaming callers await this first so the SSE
 * `meta` frame (route, receipt, private sources) can be emitted before any
 * model tokens, and retrieval failures can still become plain JSON errors.
 */
export async function prepareFusionQuery(
  queryOrInput: string | { query: string; message?: string; history?: FusionChatTurn[] },
  options: RunFusionQueryOptions = {},
): Promise<PreparedFusionQuery> {
  const startedAt = Date.now();
  const query =
    typeof queryOrInput === "string"
      ? queryOrInput.trim()
      : cleanString(queryOrInput.query ?? queryOrInput.message);
  const history = sanitizeFusionHistory(
    options.history ??
      (typeof queryOrInput === "string" ? undefined : queryOrInput.history),
  );
  const workspaceId = cleanString(options.workspaceId ?? options.workspace_id) || null;
  const hasInjectedPrivateSearch = Boolean(
    options.searchPrivateFn || options.privateSearchFn || options.searchWorkspaceFn,
  );
  const hasWorkspaceContext =
    Boolean(workspaceId) || options.hasWorkspaceContext === true || hasInjectedPrivateSearch;
  const route = classifyQueryRoute(query, hasWorkspaceContext);
  const lang = resolveLang(query, options.lang);
  const register = resolveThaiRegister(options.register);
  const reasoningEffort = resolveReasoningEffort(options.reasoningEffort);

  const searchCentralFn =
    options.searchCentralFn ?? options.centralSearchFn ?? searchCentralKnowledge;
  const searchPrivateFn =
    options.searchPrivateFn ??
    options.privateSearchFn ??
    options.searchWorkspaceFn ??
    searchWorkspaceKnowledge;
  const ragOptions: WorkspaceRagOptions = {
    ...(options.client ? { client: options.client } : {}),
    ...(options.db ? { db: options.db } : {}),
    ...(options.embedder ? { embedder: options.embedder } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.preferRemote !== undefined ? { preferRemote: options.preferRemote } : {}),
  };

  const runCentral = async (): Promise<CentralSearchResult[]> => {
    const found = await searchCentralFn(query, { limit: 6, includeEmerging: true });
    return filterWeakCentralResults(query, Array.isArray(found) ? found : []);
  };
  const runPrivate = async (): Promise<WorkspaceKnowledgeSearchResult[]> => {
    if (!workspaceId && !hasInjectedPrivateSearch) return [];
    const found = await searchPrivateFn(workspaceId ?? "", query, { ...ragOptions, limit: 6 });
    return (Array.isArray(found) ? found : []).filter(
      (result) => result && (!workspaceId || result.workspace_id === workspaceId),
    );
  };

  let centralResults: CentralSearchResult[] = [];
  let privateResults: WorkspaceKnowledgeSearchResult[] = [];
  if (route === "central") {
    try {
      centralResults = await runCentral();
    } catch {
      centralResults = [];
    }
  } else if (route === "private") {
    try {
      privateResults = await runPrivate();
    } catch {
      privateResults = [];
    }
  } else {
    const [central, priv] = await Promise.all([
      runCentral().catch(() => [] as CentralSearchResult[]),
      runPrivate().catch(() => [] as WorkspaceKnowledgeSearchResult[]),
    ]);
    centralResults = central;
    privateResults = priv;
  }

  if (route !== "private" && centralResults.length === 0 && isBroadOverviewQuery(query)) {
    try {
      const broadOverviewFallbackFn =
        options.broadOverviewFallbackFn ??
        options.fetchBroadOverviewFallbackFn ??
        options.fallbackReaderFn ??
        fetchBroadOverviewFallback;
      const fallbackRows = await broadOverviewFallbackFn(BROAD_OVERVIEW_FALLBACK_LIMIT);
      centralResults = (Array.isArray(fallbackRows) ? fallbackRows : []).filter(
        (row): row is CentralSearchResult => Boolean(row) && typeof row === "object",
      ) as CentralSearchResult[];
    } catch {
      centralResults = [];
    }
  }

  const centralReceipt =
    route === "private"
      ? emptyReceipt(lang)
      : centralResults.length > 0
        ? buildConsensusReceipt(centralResults, lang)
        : emptyReceipt(lang);
  const privateSources = privateResults.map(toPrivateCitation);

  const deterministicReply = buildDeterministicReply({
    route,
    lang,
    centralResults,
    receipt: centralReceipt,
    privateResults,
  });

  const hasEvidence =
    (route !== "private" && centralReceipt.verifiedSourceCount > 0) || privateResults.length > 0;
  const strategyFollowUp = isStrategyFollowUp(query, history);
  const hasConversationalContext =
    strategyFollowUp && centralResults.length === 0 && privateResults.length === 0;

  return {
    query,
    route,
    lang,
    register,
    reasoningEffort,
    centralResults,
    privateResults,
    centralReceipt,
    privateSources,
    deterministicReply,
    hasEvidence,
    history,
    hasConversationalContext,
    isStrategyFollowUp: strategyFollowUp,
    strategyFollowUp,
    startedAt,
  };
}

function toFusionQueryResult(
  prepared: PreparedFusionQuery,
  reply: string,
  meta?: { model?: string; provider?: string; reasoningEffort?: FusionReasoningEffort },
): FusionQueryResult {
  return {
    ok: true,
    route: prepared.route,
    reply: prepared.lang === "th" ? normalizeThaiRegister(reply, prepared.register) : reply,
    centralReceipt: prepared.centralReceipt,
    privateSources: prepared.privateSources,
    latencyMs: Math.max(0, Date.now() - prepared.startedAt),
    ...(meta?.model ? { model: meta.model } : {}),
    ...(meta?.provider ? { provider: meta.provider } : {}),
    ...(meta?.reasoningEffort ? { reasoningEffort: meta.reasoningEffort } : {}),
  };
}

/**
 * Run one fusion chat query. Central and private searches run in parallel on
 * the `fusion` route; single-source routes call only their own source. The
 * reply is LLM-grounded when a model is available and always falls back to a
 * deterministic summary citing the same evidence. Thai replies are normalized
 * to one politeness register (`khrap` by default).
 */
export async function runFusionQuery(
  query: string,
  options?: RunFusionQueryOptions,
): Promise<FusionQueryResult>;
export async function runFusionQuery(
  input: { query: string; message?: string; history?: FusionChatTurn[] },
  options?: RunFusionQueryOptions,
): Promise<FusionQueryResult>;
export async function runFusionQuery(
  queryOrInput: string | { query: string; message?: string; history?: FusionChatTurn[] },
  options: RunFusionQueryOptions = {},
): Promise<FusionQueryResult> {
  const prepared = await prepareFusionQuery(queryOrInput, options);
  let reply = prepared.deterministicReply;
  let llmMeta: { model?: string; provider?: string; reasoningEffort?: FusionReasoningEffort } = {};
  if ((prepared.hasEvidence || prepared.hasConversationalContext) && prepared.query) {
    const callLlmFn = options.callLlmFn ?? options.llmFn ?? callServerLlm;
    try {
      const llm = await callLlmFn(
        buildFusionLlmPrompt({
          query: prepared.query,
          lang: prepared.lang,
          route: prepared.route,
          centralResults: prepared.centralResults,
          receipt: prepared.centralReceipt,
          privateResults: prepared.privateResults,
          history: prepared.history,
          register: prepared.register,
          hasConversationalContext: prepared.hasConversationalContext,
          isStrategyFollowUp: prepared.isStrategyFollowUp,
        }),
        {
          temperature: 0.3,
          maxOutputTokens: 700,
          responseMimeType: null,
          reasoningEffort: prepared.reasoningEffort,
          timeoutMs: fusionTimeoutMs(prepared.reasoningEffort),
        },
      );
      if (llm?.ok && typeof llm.text === "string" && llm.text.trim()) {
        const cleaned = stripUrlsFromReply(llm.text.trim()).trim();
        if (cleaned) {
          reply = cleaned;
          llmMeta = { ...llmMetaFrom(llm), reasoningEffort: prepared.reasoningEffort };
        }
      }
    } catch {
      reply = prepared.deterministicReply;
    }
  }
  return toFusionQueryResult(prepared, reply, llmMeta);
}

/**
 * Complete a prepared fusion query with streamed model tokens. Emits the
 * retrieval meta first, forwards each delta, and falls back to the
 * deterministic grounded reply when streaming fails, returns empty, or
 * there is no evidence. The returned result is the final `done` payload
 * (Thai replies normalized to one register).
 */
export async function completeFusionQueryStream(
  prepared: PreparedFusionQuery,
  options: RunFusionQueryOptions = {},
  handlers: FusionStreamHandlers = {},
): Promise<FusionQueryResult> {
  handlers.onMeta?.({
    route: prepared.route,
    centralReceipt: prepared.centralReceipt,
    privateSources: prepared.privateSources,
  });

  const reasoningEffort: FusionReasoningEffort =
    handlers.reasoningEffort === "low" || handlers.reasoningEffort === "high"
      ? handlers.reasoningEffort
      : options.reasoningEffort === "low" || options.reasoningEffort === "high"
        ? options.reasoningEffort
        : resolveReasoningEffort(prepared.reasoningEffort);
  let llmMeta: { model?: string; provider?: string; reasoningEffort?: FusionReasoningEffort } = {};

  let reply = prepared.deterministicReply;
  let emittedDelta = false;
  const emitDelta = (text: string): void => {
    if (!text) return;
    emittedDelta = true;
    handlers.onDelta?.(text);
  };

  const effectiveHistory = sanitizeFusionHistory(
    prepared.history && prepared.history.length > 0 ? prepared.history : options.history,
  );
  const effectiveHasConversationalContext =
    prepared.hasConversationalContext ??
    (isStrategyFollowUp(prepared.query, effectiveHistory) &&
      (prepared.centralResults?.length ?? 0) === 0 &&
      (prepared.privateResults?.length ?? 0) === 0);
  const effectiveIsStrategyFollowUp =
    prepared.isStrategyFollowUp ??
    prepared.strategyFollowUp ??
    isStrategyFollowUp(prepared.query, effectiveHistory);

  if ((prepared.hasEvidence || effectiveHasConversationalContext) && prepared.query) {
    const callLlmStreamFn =
      handlers.callLlmStreamFn ??
      handlers.callServerLlmStream ??
      handlers.callModelStreamFn ??
      handlers.llmStreamFn ??
      options.callLlmStreamFn ??
      options.callServerLlmStream ??
      options.callModelStreamFn ??
      options.llmStreamFn ??
      callServerLlmStream;
    if (typeof callLlmStreamFn === "function") {
      let streamedText = "";
      try {
        const prompt = buildFusionLlmPrompt({
          query: prepared.query,
          lang: prepared.lang,
          route: prepared.route,
          centralResults: prepared.centralResults,
          receipt: prepared.centralReceipt,
          privateResults: prepared.privateResults,
          history: effectiveHistory,
          register: prepared.register ?? options.register,
          hasConversationalContext: effectiveHasConversationalContext,
          isStrategyFollowUp: effectiveIsStrategyFollowUp,
        });
        const llm = await callLlmStreamFn([{ role: "user", content: prompt }], {
          temperature: 0.3,
          maxOutputTokens: 700,
          reasoningEffort,
          timeoutMs: fusionTimeoutMs(reasoningEffort),
          signal: handlers.signal ?? options.signal,
          onDelta: (text: string) => {
            if (!text) return;
            streamedText += text;
            emitDelta(stripUrlsFromReply(text));
          },
        });
        const resultText =
          llm?.ok && typeof llm.text === "string"
            ? stripUrlsFromReply(llm.text.trim()).trim()
            : "";
        if (llm?.ok && (resultText || streamedText.trim())) {
          reply = resultText || stripUrlsFromReply(streamedText.trim()).trim();
          if (reply) llmMeta = { ...llmMetaFrom(llm), reasoningEffort };
          if (!reply) {
            reply = prepared.deterministicReply;
            if (!emittedDelta) emitDelta(reply);
          } else if (!streamedText.trim() && resultText) {
            emitDelta(resultText);
          }
        } else if (!emittedDelta) {
          emitDelta(reply);
        }
      } catch {
        reply = prepared.deterministicReply;
        if (!emittedDelta) emitDelta(reply);
      }
    } else if (!emittedDelta) {
      emitDelta(reply);
    }
  } else {
    emitDelta(reply);
  }

  return toFusionQueryResult(prepared, reply, llmMeta);
}

/** Prepare a fusion query, then complete it with streamed tokens. */
export async function runFusionQueryStream(
  queryOrInput: string | { query: string; message?: string; history?: FusionChatTurn[] },
  options: RunFusionQueryOptions = {},
  handlers: FusionStreamHandlers = {},
): Promise<FusionQueryResult> {
  const prepared = await prepareFusionQuery(queryOrInput, options);
  return completeFusionQueryStream(prepared, options, handlers);
}

export const runFusionChat = runFusionQuery;
