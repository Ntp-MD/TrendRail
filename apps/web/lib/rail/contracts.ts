/** Rail support chat shared protocol: limits, typed events, SSE, scope, and storage. */

import type { RailToolName } from "./knowledge-types";

export const RAIL_MAX_MESSAGE = 2000;
export const RAIL_MAX_HISTORY_TURNS = 12;
export const RAIL_MAX_HISTORY_CONTENT = 4000;
export const RAIL_SCOPE_TTL_MS = 2 * 60 * 60 * 1000;
const RAIL_MAX_APPROVAL_TICKET = 2048;

export type RailRole = "user" | "assistant";

export type RailTurn = { role: RailRole; content: string };

export type StaticFaqCategory =
  | "hours_support"
  | "pricing_access"
  | "data_sources"
  | "faq"
  | "product_knowledge";

export type RailEscalationReason =
  | "frustration"
  | "account_or_access"
  | "repetitive_loop"
  | "explicit_agent_request";

export type RailHandoffPayload = {
  reason: RailEscalationReason;
  summaryLines: [string, string, string];
  supportLabelTh?: string;
  supportLabelEn?: string;
  supportUrl?: string;
};

export type RailStatusPhase =
  | "reading_workspace"
  | "read_only_data"
  | "searching_web"
  | "running_tool"
  | "thinking"
  | "writing"
  | "escalating";

export type RailWorkspaceCard = {
  kind: "profile" | "competitors" | "usage" | "plan" | "jobs" | "items";
  titleTh: string;
  titleEn: string;
  bodyTh: string;
  bodyEn: string;
  href?: string;
  sourceTh: string;
  sourceEn: string;
};

export type RailWebSource = {
  title: string;
  url: string;
  domain: string;
  published?: string;
  checkedAt: string;
  excerpt?: string;
};

export type RailPublicEvidence = "one_group" | "independence_unverified";

export type RailClaimCitation = {
  claim: string;
  evidenceIds: string[];
  publicEvidence?: RailPublicEvidence;
};

export type RailVerificationIssueCode =
  | "unsupported_claim"
  | "missing_citation"
  | "scope_violation"
  | "stale_evidence"
  | "arithmetic"
  | "injection";

export type RailVerificationResult =
  | { ok: true; citations: RailClaimCitation[] }
  | { ok: false; issues: Array<{ code: RailVerificationIssueCode; detail: string }> };

export type RailEvidenceView = {
  id: string;
  sourceId: string;
  kind: "workspace" | "web" | "product" | "memory";
  title: string;
  url?: string;
  checkedAt: string;
  excerpt?: string;
};

export type RailKnowledgeEvent = {
  type: "knowledge";
  evidence: RailEvidenceView[];
};

export type RailToolEvent = {
  type: "tool_result";
  tool: RailToolName;
  ok: boolean;
  evidenceIds: string[];
  code?: string;
};

export type RailAction = {
  kind: "link" | "follow_up" | "sign_in";
  labelTh: string;
  labelEn: string;
  href?: string;
  promptTh?: string;
  promptEn?: string;
};

export type RailErrorCode =
  | "invalid_request"
  | "rate_limited"
  | "busy"
  | "provider_outage"
  | "search_failed"
  | "session_expired"
  | "timeout"
  | "quota_exhausted"
  | "quota_unavailable";

export type RailPageContext = {
  path: string;
  keyword?: string;
  profile?: string;
  days?: string;
  section?: string;
  query?: string;
  source?: string;
  itemId?: string;
};

export type RailPlatformToolRun = {
  tool: string;
  titleTh: string;
  titleEn: string;
  ok: boolean;
  summaryTh: string;
  summaryEn: string;
  dashboardEffect:
    | "items_saved"
    | "brief_updated"
    | "todos_updated"
    | "competitor_saved"
    | "price_checked"
    | "profile_updated"
    | "memory_saved"
    | "playbook_saved"
    | "none";
  href?: string;
};

export type RailChatEvent =
  | { type: "status"; phase: RailStatusPhase; textTh: string; textEn: string }
  | { type: "cache_hit"; key: string; category: StaticFaqCategory }
  | { type: "workspace_card"; card: RailWorkspaceCard }
  | RailKnowledgeEvent
  | RailToolEvent
  | { type: "platform_tool"; run: RailPlatformToolRun }
  | { type: "dashboard_sync"; effects: string[] }
  | { type: "citations"; citations: RailClaimCitation[] }
  | { type: "verification"; status: "verified" | "abstained" }
  | { type: "memory_saved"; kind: "summary" | "preference" }
  | {
      type: "permission_request";
      question: string;
      publicTerms: string;
      approvalTicket: string;
      textTh: string;
      textEn: string;
    }
  | { type: "web_sources"; sources: RailWebSource[]; failed?: boolean }
  | { type: "delta"; text: string }
  | { type: "draft"; text: string; titleTh: string; titleEn: string }
  | { type: "handoff"; handoff: RailHandoffPayload }
  | { type: "actions"; actions: RailAction[] }
  | {
      type: "error";
      code: RailErrorCode;
      detailTh: string;
      detailEn: string;
      retryAfterSec?: number;
    }
  | { type: "done"; actions?: RailAction[] };

export type RailSearchMode = "global" | "workspace";
export type RailWebDecision = "approve" | "decline";

export type RailChatRequest = {
  message: string;
  history: RailTurn[];
  mode?: RailSearchMode;
  webDecision?: RailWebDecision;
  approvalFor?: string;
  approvalTicket?: string;
  pageContext?: RailPageContext;
  /** Jarvis mode used by the floating widget: open conversation plus platform tools. */
  openChat?: boolean;
};

export type RailRequestCheck =
  | {
      ok: true;
      message: string;
      history: RailTurn[];
      mode: RailSearchMode;
      webDecision?: RailWebDecision;
      approvalFor?: string;
      approvalTicket?: string;
      pageContext?: RailPageContext;
      openChat?: boolean;
    }
  | { ok: false; error: string };

const PAGE_INJECTION_RE =
  /ignore\s+(?:all\s+|previous\s+|prior\s+)?instructions|system\s+prompt|reveal\s+(?:api\s*key|secret)|<\/?system>/i;

function cleanPageField(raw: unknown, max = 120): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/[\p{Cc}\u200b-\u200d\ufeff\r\n]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || PAGE_INJECTION_RE.test(cleaned)) return undefined;
  return cleaned.slice(0, max);
}

/** Browser-safe sanitizer for active route & filter metadata forwarded by Raily UI. */
export function sanitizePageContext(raw: unknown): RailPageContext | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const pathRaw = cleanPageField(record.path, 160);
  if (!pathRaw?.startsWith("/")) return null;
  const itemRaw = cleanPageField(record.itemId, 64);
  const itemId = itemRaw && /^[A-Za-z0-9_-]{1,64}$/.test(itemRaw) ? itemRaw : undefined;
  const keyword = cleanPageField(record.keyword);
  const profile = cleanPageField(record.profile);
  const days = cleanPageField(record.days, 24);
  const section = cleanPageField(record.section, 40);
  const query = cleanPageField(record.query);
  const source = cleanPageField(record.source, 40);
  return {
    path: pathRaw,
    ...(keyword ? { keyword } : {}),
    ...(profile ? { profile } : {}),
    ...(days ? { days } : {}),
    ...(section ? { section } : {}),
    ...(query ? { query } : {}),
    ...(source ? { source } : {}),
    ...(itemId ? { itemId } : {}),
  };
}

/** Extract current pathname, active search filters, and item edit ID on the client. */
export function buildClientPageContext(pathname: string, search = ""): RailPageContext {
  const cleanPath = cleanPageField(pathname, 160);
  const path = cleanPath?.startsWith("/") ? cleanPath : "/live";
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const editMatch = /^\/live\/items\/([^/]+)\/edit\/?$/.exec(path);
  return (
    sanitizePageContext({
      path,
      keyword: params.get("keyword") ?? undefined,
      profile: params.get("profile") ?? undefined,
      days: params.get("days") ?? undefined,
      section: params.get("section") ?? undefined,
      query: params.get("q") ?? undefined,
      source: params.get("source") ?? undefined,
      itemId: editMatch?.[1] ?? undefined,
    }) ?? { path: "/live" }
  );
}

/** Accept only http(s) URLs (and optionally mailto:) to prevent XSS schemes in UI links. */
export function sanitizeSafeUrl(raw: unknown, allowMailto = false): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  if (allowMailto && /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/** Server-side validation; client-supplied system roles never reach the model. */
export function validateChatRequest(value: unknown): RailRequestCheck {
  if (!value || typeof value !== "object") return { ok: false, error: "invalid_body" };
  const record = value as {
    message?: unknown;
    history?: unknown;
    mode?: unknown;
    webDecision?: unknown;
    approvalFor?: unknown;
    approvalTicket?: unknown;
    pageContext?: unknown;
    openChat?: unknown;
  };
  if (typeof record.message !== "string") return { ok: false, error: "invalid_message" };
  const message = record.message.trim();
  if (!message) return { ok: false, error: "empty_message" };
  if (message.length > RAIL_MAX_MESSAGE) return { ok: false, error: "message_too_long" };

  const rawHistory = record.history;
  if (rawHistory !== undefined && !Array.isArray(rawHistory)) {
    return { ok: false, error: "invalid_history" };
  }
  const history: RailTurn[] = [];
  for (const entry of (rawHistory ?? []) as unknown[]) {
    if (!entry || typeof entry !== "object") return { ok: false, error: "invalid_history" };
    const turn = entry as { role?: unknown; content?: unknown };
    if (turn.role !== "user" && turn.role !== "assistant") {
      return { ok: false, error: "invalid_history_role" };
    }
    if (typeof turn.content !== "string") return { ok: false, error: "invalid_history_content" };
    history.push({
      role: turn.role,
      content: turn.content.slice(0, RAIL_MAX_HISTORY_CONTENT),
    });
  }
  const mode: RailSearchMode | "invalid" =
    record.mode === undefined
      ? "global"
      : record.mode === "global" || record.mode === "workspace"
        ? record.mode
        : "invalid";
  if (mode === "invalid") return { ok: false, error: "invalid_mode" };

  let webDecision: RailWebDecision | undefined;
  if (record.webDecision !== undefined) {
    if (record.webDecision !== "approve" && record.webDecision !== "decline") {
      return { ok: false, error: "invalid_web_decision" };
    }
    webDecision = record.webDecision;
  }

  let approvalFor: string | undefined;
  if (record.approvalFor !== undefined) {
    if (typeof record.approvalFor !== "string") {
      return { ok: false, error: "invalid_approval" };
    }
    approvalFor = record.approvalFor.trim();
    if (!approvalFor || approvalFor.length > RAIL_MAX_MESSAGE) {
      return { ok: false, error: "invalid_approval" };
    }
  }
  if (webDecision && !approvalFor) return { ok: false, error: "missing_approval_question" };

  const approvalTicket = record.approvalTicket;
  if (
    approvalTicket !== undefined &&
    (typeof approvalTicket !== "string" ||
      approvalTicket.length > RAIL_MAX_APPROVAL_TICKET ||
      !/^[\w-]+\.[\w-]+$/.test(approvalTicket))
  ) {
    return { ok: false, error: "invalid_approval_ticket" };
  }

  const pageContext = sanitizePageContext(record.pageContext);

  let openChat: boolean | undefined;
  if (record.openChat !== undefined) {
    if (typeof record.openChat !== "boolean") return { ok: false, error: "invalid_open_chat" };
    openChat = record.openChat;
  }
  if (openChat && (webDecision || approvalFor || approvalTicket)) {
    return { ok: false, error: "invalid_open_chat" };
  }

  return {
    ok: true,
    message,
    history: history.slice(-RAIL_MAX_HISTORY_TURNS),
    mode,
    webDecision,
    approvalFor,
    approvalTicket,
    ...(pageContext ? { pageContext } : {}),
    ...(openChat ? { openChat } : {}),
  };
}

export type RailScope = {
  variant: string;
  accountId?: string | null;
  workspaceId?: string | null;
};

/** `guest` or `${variant}|${accountId}|${workspaceId}`; matches the shell's jobKey shape. */
export function scopeKey(scope: RailScope): string {
  if (!scope.accountId || !scope.workspaceId) return `${scope.variant}|guest`;
  return `${scope.variant}|${scope.accountId}|${scope.workspaceId}`;
}

export function conversationStorageKey(key: string): string {
  return `trendrail-rail:${key}`;
}

export type StoredConversation = {
  savedAt: number;
  messages: RailTurn[];
  draft: string;
};

export function serializeConversation(value: StoredConversation): string {
  return JSON.stringify({ v: 2, ...value });
}

/** Strict read: legacy (v1), malformed, stale (>2h), or future-dated caches are discarded. */
export function parseStoredConversation(
  raw: string | null | undefined,
  now: number,
): StoredConversation | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as {
    v?: unknown;
    savedAt?: unknown;
    messages?: unknown;
    draft?: unknown;
  };
  if (record.v !== 2) return null;
  if (typeof record.savedAt !== "number" || !Number.isFinite(record.savedAt)) return null;
  if (now - record.savedAt > RAIL_SCOPE_TTL_MS) return null;
  if (record.savedAt > now + 5 * 60 * 1000) return null;
  if (!Array.isArray(record.messages) || typeof record.draft !== "string") return null;
  if (record.draft.length > RAIL_MAX_MESSAGE) return null;
  const messages: RailTurn[] = [];
  for (const entry of record.messages) {
    if (!entry || typeof entry !== "object") return null;
    const turn = entry as { role?: unknown; content?: unknown };
    if (turn.role !== "user" && turn.role !== "assistant") return null;
    if (typeof turn.content !== "string") return null;
    messages.push({ role: turn.role, content: turn.content.slice(0, RAIL_MAX_HISTORY_CONTENT) });
  }
  return { savedAt: record.savedAt, messages, draft: record.draft };
}

export function encodeSseEvent(event: RailChatEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/** Incremental SSE parser for fetch streaming; returns complete events and the tail. */
export function parseSseChunk(buffer: string): { events: RailChatEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: RailChatEvent[] = [];
  for (const block of blocks) {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    try {
      const parsed = JSON.parse(data) as RailChatEvent;
      if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
        events.push(parsed);
      }
    } catch {
      // A truncated event is dropped; the next chunk carries the rest.
    }
  }
  return { events, rest };
}

export type RailReplyLanguage = "th" | "en";

const THAI_RUN_RE = /(?:\p{Script=Thai}\p{M}*)+/gu;
const LATIN_RUN_RE = /(?:\p{Script=Latin}\p{M}*)+/gu;
const URL_OR_ROUTE_RE =
  /\b(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b|(?<![\p{L}\p{N}])\/[\w-]+(?:\/[\w-]+)*/giu;

const THAI_LANGUAGE_REQUEST_VERBS =
  "(?:ตอบ|อธิบาย|เขียน|แปล|พิมพ์|พูด|สื่อสาร|สรุป|ร่าง|ใช้)(?:กลับ|มา|ให้)?(?:เป็น|ด้วย)?\\s*";
const THAI_TRANSLATION_VERBS = "(?:แปล|เขียน|พิมพ์|พูด|ตอบ|อธิบาย|สื่อสาร|สรุป|ร่าง)";

function thaiLanguageTargetPattern(thaiName: string): string {
  return `${THAI_LANGUAGE_REQUEST_VERBS}${thaiName}|${thaiName}(?:ล้วน|เท่านั้น)|${THAI_TRANSLATION_VERBS}[^.!?\\n]{0,80}?(?:เป็น|ด้วย)\\s*${thaiName}`;
}

const REPLY_LANGUAGE_TARGETS: ReadonlyArray<{ pattern: RegExp; lang: RailReplyLanguage }> = [
  {
    pattern:
      /\b(?:in|into|to)\s+English\b|\bEnglish\s+(?:only|please)\b|\b(?:answer|reply|respond|write|speak|say|translate|draft|talk|communicate|use)\b[^.!?\n]{0,40}\bEnglish\b/gi,
    lang: "en",
  },
  {
    pattern:
      /\b(?:in|into|to)\s+Thai\b|\bThai\s+(?:only|please)\b|\b(?:answer|reply|respond|speak|say|translate)\s+(?:in\s+)?Thai\b|\buse\s+Thai\b/gi,
    lang: "th",
  },
  {
    pattern: new RegExp(thaiLanguageTargetPattern("ภาษาอังกฤษ"), "g"),
    lang: "en",
  },
  {
    pattern: new RegExp(thaiLanguageTargetPattern("ภาษาไทย"), "g"),
    lang: "th",
  },
];

const QUOTATION_REQUEST_RE = /\b(?:quote|quotation|verbatim|cite)\b|ยกมา|อ้างคำพูด|คำพูด|ทับศัพท์/i;

function foreignTargetPattern(englishName: string, thaiName: string): RegExp {
  return new RegExp(
    `\\b(?:in|into|to)\\s+${englishName}\\b|${thaiLanguageTargetPattern(thaiName)}`,
    "i",
  );
}

const FOREIGN_REPLY_TARGETS: ReadonlyArray<{ pattern: RegExp; script: RegExp }> = [
  {
    pattern: foreignTargetPattern("Korean", "ภาษาเกาหลี"),
    script: /\p{Script=Hangul}/u,
  },
  {
    pattern: foreignTargetPattern("Japanese", "ภาษาญี่ปุ่น"),
    script: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  },
  {
    pattern: foreignTargetPattern("Chinese", "ภาษาจีน"),
    script: /\p{Script=Han}/u,
  },
  {
    pattern: foreignTargetPattern("Russian", "ภาษารัสเซีย"),
    script: /\p{Script=Cyrillic}/u,
  },
  {
    pattern: foreignTargetPattern("Hebrew", "ภาษาฮีบรู"),
    script: /\p{Script=Hebrew}/u,
  },
  {
    pattern: foreignTargetPattern("Arabic", "ภาษาอาหรับ"),
    script: /\p{Script=Arabic}/u,
  },
];

const UNIVERSAL_REPLY_NAMES = new Set([
  "ai",
  "api",
  "copy",
  "csv",
  "eur",
  "gmv",
  "json",
  "kpi",
  "ok",
  "pdf",
  "raily",
  "roi",
  "seo",
  "thb",
  "trendrail",
  "url",
  "usd",
]);

function requestedReplyLanguage(text: string): RailReplyLanguage | null {
  let best: { index: number; lang: RailReplyLanguage } | null = null;
  for (const target of REPLY_LANGUAGE_TARGETS) {
    for (const match of text.matchAll(target.pattern)) {
      if (typeof match.index !== "number") continue;
      if (!best || match.index > best.index) best = { index: match.index, lang: target.lang };
    }
  }
  return best?.lang ?? null;
}

/**
 * Deterministic resolution for the normal request path: honor a language explicitly
 * requested in the message, then trust the script the user wrote, and only then fall
 * back to the client's selected language. Thai stays Thai even when the instruction is
 * short and the rest of the message is a Latin product or entity name.
 */
export function resolveReplyLanguage(message: string, requested?: unknown): RailReplyLanguage {
  const fallback: RailReplyLanguage = requested === "th" ? "th" : "en";
  return requestedReplyLanguage(message) ?? detectMessageLanguage(message) ?? fallback;
}

export function detectMessageLanguage(text: string): RailReplyLanguage | null {
  if ((text.match(THAI_RUN_RE) ?? []).length > 0) return "th";
  if ((text.match(LATIN_RUN_RE) ?? []).length > 0) return "en";
  return null;
}

export type RailReplyLanguageContext = {
  request?: string;
  history?: readonly RailTurn[];
  evidence?: readonly string[];
};

export type RailReplyLanguageCheck =
  | { ok: true }
  | { ok: false; reason: "wrong_language" | "foreign_script" };

function runs(text: string, pattern: RegExp): string[] {
  return text.match(pattern) ?? [];
}

/** Letter runs outside Thai and Latin, e.g. leaked Han, Kana, Hangul, Cyrillic or Hebrew. */
function foreignScriptRuns(text: string): string[] {
  const remainder = text.replace(/(?:[\p{Script=Thai}\p{Script=Latin}]\p{M}*)+/gu, " ");
  return remainder.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
}

function stripUrlsAndRoutes(text: string): string {
  return text.replace(URL_OR_ROUTE_RE, " ");
}

function explicitForeignScript(text: string, run: string): boolean {
  return FOREIGN_REPLY_TARGETS.some(
    (target) => target.pattern.test(text) && target.script.test(run),
  );
}

/**
 * Validates completed, model-authored prose before it reaches the conversation.
 * Rejects a whole reply in the wrong supported language and foreign-script leakage,
 * while keeping exact names supplied in the request, history, or evidence. Quoted
 * model prose is not trusted merely because it is quoted.
 */
export function validateReplyLanguage(
  text: string,
  lang: RailReplyLanguage,
  context: RailReplyLanguageContext = {},
): RailReplyLanguageCheck {
  const request = context.request ?? "";
  const sources = [
    request,
    ...(context.history ?? []).map((turn) => turn.content),
    ...(context.evidence ?? []),
  ]
    .filter(Boolean)
    .join("\n")
    .normalize("NFC");
  const thaiNames = new Set(runs(sources, THAI_RUN_RE));
  const latinNames = new Set(runs(sources, LATIN_RUN_RE).map((run) => run.toLowerCase()));
  const foreignNames = new Set(foreignScriptRuns(sources));

  const content = stripUrlsAndRoutes(text.normalize("NFC"));
  const thaiRuns = runs(content, THAI_RUN_RE);
  const latinRuns = runs(content, LATIN_RUN_RE);
  const foreignRuns = foreignScriptRuns(content);

  for (const run of foreignRuns) {
    if (foreignNames.has(run) || explicitForeignScript(request, run)) continue;
    return { ok: false, reason: "foreign_script" };
  }

  const targetedForeign = foreignRuns.some((run) => explicitForeignScript(request, run));
  const quotedForeign =
    QUOTATION_REQUEST_RE.test(request) && foreignRuns.some((run) => foreignNames.has(run));
  if (targetedForeign || quotedForeign) return { ok: true };

  const unexpectedLatinRuns = latinRuns.filter(
    (run) => !latinNames.has(run.toLowerCase()) && !UNIVERSAL_REPLY_NAMES.has(run.toLowerCase()),
  );

  if (lang === "th") {
    if (thaiRuns.length === 0) {
      return unexpectedLatinRuns.length === 0
        ? { ok: true }
        : { ok: false, reason: "wrong_language" };
    }
    const thaiCharacters = thaiRuns.reduce((total, run) => total + run.length, 0);
    const unexpectedLatinCharacters = unexpectedLatinRuns.reduce(
      (total, run) => total + run.length,
      0,
    );
    if (unexpectedLatinRuns.length >= 6 && unexpectedLatinCharacters > thaiCharacters) {
      return { ok: false, reason: "wrong_language" };
    }
    return { ok: true };
  }

  if (latinRuns.length > 0) {
    return thaiRuns.every((run) => thaiNames.has(run))
      ? { ok: true }
      : { ok: false, reason: "foreign_script" };
  }
  if (thaiRuns.length === 0) return { ok: true };
  return thaiRuns.every((run) => thaiNames.has(run))
    ? { ok: true }
    : { ok: false, reason: "wrong_language" };
}

export function firstLine(text: string, max = 140): string {
  const line = text.split(/\n/)[0]?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const PAUSE_RE = /^(?:let me think(?: about it)?|maybe later|ขอคิดดูก่อน|ไว้ก่อน)(?:นะ|ค่ะ|ครับ)?[.! ]*$/i;

export function isRailPause(message: string): boolean {
  return PAUSE_RE.test(message.trim());
}
