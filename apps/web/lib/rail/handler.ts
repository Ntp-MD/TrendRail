import "server-only";

import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { callServerLlm, callServerLlmStream } from "@/lib/ai/adapters/server";
import { refundBucketQuota, reserveBucketQuota } from "@/lib/ai/quota";
import type { readJarvisBrain } from "@/lib/rail/brain-store";
import { resolveStaticInquiry, StaticInquiryCache, type StaticInquiryHit } from "@/lib/rail/cache";
import type { readRailWorkspaceSnapshot } from "@/lib/rail/context-snapshot";
import {
  encodeSseEvent,
  isRailPause,
  type RailAction,
  type RailChatEvent,
  type RailClaimCitation,
  type RailEvidenceView,
  type RailPlatformToolRun,
  type RailReplyLanguage,
  type RailTurn,
  type RailWebSource,
  resolveReplyLanguage,
  scopeKey,
  validateChatRequest,
  validateReplyLanguage,
} from "@/lib/rail/contracts";
import {
  analyzeEscalation,
  buildEscalationReply,
  buildHandoffPayload,
  buildThreeLineSummary,
  pureGreetingReply,
} from "@/lib/rail/escalation";
import { guestQuotaDay, hashGuestIp, reserveGuestQuota } from "@/lib/rail/guest-quota";
import { railKnowledgeEnabled } from "@/lib/rail/knowledge-config";
import { createRailKnowledgeRuntime } from "@/lib/rail/knowledge-runtime";
import type { RailEvidence, RailRetrievalScope, RailToolName } from "@/lib/rail/knowledge-types";
import { classifyClaimEvidence, type MarketClaimEvidence } from "@/lib/rail/market-consensus";
import type { executePlatformTool } from "@/lib/rail/platform-tools";
import { productKnowledgeReply } from "@/lib/rail/product-knowledge";
import { buildRailMessages, type RailChatMessage } from "@/lib/rail/prompt";
import {
  clientIpKey,
  InFlightGuard,
  RAIL_RATE_LIMITS,
  SlidingWindowLimiter,
} from "@/lib/rail/rate-limit";
import { readWorkspaceFacts, workspaceFactsEvidence } from "@/lib/rail/readers";
import {
  asksForAccountSubscription,
  asksForPracticalGuidance,
  buildPublicSearchQuery,
  classifyRailIntent,
  decidePublicSearchWithModel,
  isConversationArithmeticQuestion,
  isGoalOrPredictionQuestion,
  isNavigationIntent,
  isPrivateAccountOrWorkspaceQuestion,
  isPublicOfferComparison,
  navigationFastPathReply,
  needsCurrentPublicFacts,
  RAIL_WEB_TIMEOUT_MS,
  reasoningEffortForMessage,
  routeRailTurn,
  searchPublicWeb,
  wantsWebOptOut,
} from "@/lib/rail/retrieval";
import {
  assessRailRequest,
  type RailSafetyScreener,
  screenEvidence,
  screenOutgoingReply,
  screenWebSources,
} from "@/lib/rail/safety";
import { createRailSearchApproval } from "@/lib/rail/search-approval";
import { resolveRailSession } from "@/lib/rail/session";
import { recordRailUsage } from "@/lib/rail/usage";
import { createRailVerifier } from "@/lib/rail/verifier";
import {
  formatWriteConfirmationRefusal,
  formatWriteRefusal,
  isWritableWriteRole,
  parseWriteConfirmationCommand,
} from "@/lib/rail/write-confirmation";
import { appVariant, isOpenAccessForRequest } from "@/lib/variant";
import { writeScope } from "@/lib/workspaces/scoped";

const MAX_BODY_BYTES = 100_000;

const STATUS_COPY = {
  running_tool: { textTh: "กำลังตรวจข้อมูลที่เกี่ยวข้อง…", textEn: "Checking relevant information…" },
  searching_web: { textTh: "กำลังค้นหาเว็บ", textEn: "Searching the web" },
  thinking: { textTh: "กำลังเรียบเรียงคำตอบ", textEn: "Composing the answer" },
  writing: { textTh: "กำลังร่างข้อความ", textEn: "Drafting the copy" },
  escalating: {
    textTh: "กำลังสรุปประเด็น 3 บรรทัด",
    textEn: "Preparing 3-line support summary",
  },
} as const;

const REPLY_LANGUAGE_FALLBACK: Record<RailReplyLanguage, string> = {
  th: "ขออภัย ฉันไม่สามารถสร้างคำตอบที่ตรงกับภาษาที่เลือกได้ในตอนนี้ ลองอีกครั้งค่ะ",
  en: "Sorry, I couldn’t produce a reply in the selected language right now. Please try again.",
};

const DRAFT_LANGUAGE_FALLBACK: Record<RailReplyLanguage, string> = {
  th: "ฉันไม่สามารถแสดงร่างข้อความนี้ได้เนื่องจากไม่ตรงกับภาษาที่เลือกค่ะ",
  en: "I couldn’t show that draft because it did not match the selected language.",
};

const DRAFT_SAFETY_FALLBACK: Record<RailReplyLanguage, string> = {
  th: "ฉันไม่สามารถแสดงร่างข้อความนี้ได้เนื่องจากไม่ผ่านการตรวจสอบความปลอดภัย",
  en: "I could not release that draft because it did not pass safety checks.",
};

const CLARIFICATION_LANGUAGE_FALLBACK: Record<RailReplyLanguage, string> = {
  th: "ช่วยพิมพ์คำถามอีกครั้งพร้อมรายละเอียดที่ชัดขึ้น แล้วฉันจะช่วยตอบค่ะ",
  en: "Please rephrase the question with a little more detail so I can help.",
};

const UNSAFE_REPLY_FALLBACK: Record<RailReplyLanguage, string> = {
  th: "ฉันไม่สามารถยืนยันคำตอบที่ปลอดภัยจากหลักฐานที่มีอยู่ได้ในตอนนี้",
  en: "I could not verify a safe answer from the available evidence right now.",
};

/** User is asking Raily to DO something via platform tools (check/save/publish/verify). */
const ACTION_TOOL_INTENT_RE =
  /(เช็ก|เช็ค|ตรวจ|บันทึกลง|บันทึก|อัปเดต|เผยแพร่|สร้าง.*brief|ลง .*monitor|ยืนยันราคา|check|save|publish|verify|confirm|price)/i;

/** Reply claims a completed external check or persisted change. */
const ACTION_CLAIM_RE =
  /(บันทึก.*แล้ว|เช็ก.*แล้ว|เช็ค.*แล้ว|ตรวจ.*แล้ว|ยืนยัน.*แล้ว|อัปเดต.*แล้ว|เผยแพร่.*แล้ว|ลง .*แล้ว|confirmed|saved|checked|verified|published|updated)/i;

const HONESTY_FOOTNOTE_TH =
  "หมายเหตุ: รอบนี้ผมยังไม่ได้เรียกเครื่องมือตรวจจริง ข้อความข้างบนเป็นแค่แผน — สั่งว่า “ลงมือเช็คเลย” แล้วผมจะเรียกเครื่องมือให้ดู";
const HONESTY_FOOTNOTE_EN =
  "Note: I did not run a live tool check this turn — treat the above as a plan. Say “do it now” and I will invoke the tools.";

const WRITE_SIGN_IN_REQUIRED: Record<RailReplyLanguage, string> = {
  th: "ต้องเข้าสู่ระบบด้วยบัญชีเจ้าของ แอดมิน หรือเอดิเตอร์ก่อนจึงจะยืนยันการเปลี่ยนแปลงได้ — ตอนนี้ยังไม่มีการเปลี่ยนแปลงใด ๆ ค่ะ",
  en: "Please sign in with an owner, admin, or editor account before confirming a change — nothing has been changed.",
};

/**
 * Local write-capability probe only: the shared Open Access request
 * predicate. Chat writes are rejected while the server session impersonates
 * the same owner for every visitor; reads are unaffected. A missing or
 * throwing predicate fails closed (treated as shared) — there is no
 * permissive fallback.
 */
async function resolveSharedOpenAccess(predicate: unknown): Promise<boolean> {
  if (typeof predicate !== "function") return true;
  try {
    return Boolean(await (predicate as () => Promise<unknown>)());
  } catch {
    return true;
  }
}

function trimmedServerId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isWriteRefusalText(text: string, lang: RailReplyLanguage): boolean {
  return (
    text === formatWriteConfirmationRefusal(lang) ||
    text === formatWriteRefusal(lang, "unavailable") ||
    text === formatWriteRefusal(lang, "rejected") ||
    text === formatWriteRefusal(lang, "oversized")
  );
}

export type SupportChatDeps = {
  appVariant: typeof appVariant;
  resolveSession: typeof resolveRailSession;
  callModel: typeof callServerLlm;
  callModelStream: typeof callServerLlmStream;
  searchWeb: typeof searchPublicWeb;
  recordUsage: typeof recordRailUsage;
  reserveBucketQuota: typeof reserveBucketQuota;
  refundBucketQuota: typeof refundBucketQuota;
  reserveGuestQuota: typeof reserveGuestQuota;
  screenRequest?: RailSafetyScreener;
  knowledgeEnabled: typeof railKnowledgeEnabled;
  prepareKnowledge: (input: {
    message: string;
    scope: RailRetrievalScope;
    lang: "th" | "en";
    topics: string[];
    signal?: AbortSignal;
  }) => Promise<RailPrivatePreparation>;
  readFacts: typeof readWorkspaceFacts;
  loadContextSnapshot: typeof readRailWorkspaceSnapshot;
  loadBrain: typeof readJarvisBrain;
  executeTool: typeof executePlatformTool;
  resolveOwnerId: () => Promise<string | null>;
  isOpenAccessForRequest?: typeof isOpenAccessForRequest;
  approvalSigningKey?: () => string | undefined;
  approvalNow?: () => number;
};

function jsonError(
  status: number,
  code: string,
  detailTh: string,
  detailEn: string,
  retryAfterSec?: number,
): NextResponse {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (retryAfterSec) headers["Retry-After"] = String(retryAfterSec);
  return NextResponse.json(
    { error: code, code, detailTh, detailEn, retryAfterSec },
    { status, headers },
  );
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

function guestSessionId(request: Request): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== "trendrail-rail-guest") continue;
    const value = rest.join("=").trim();
    return /^[a-f0-9-]{16,64}$/i.test(value) ? value : null;
  }
  return null;
}

function looksLikeWriting(message: string): boolean {
  return /caption|copy|post|draft|slogan|ad text|write|shorter|shorten|translate|แคปชัน|คำโฆษณา|เขียน|ร่าง|โพสต์|สโลแกน|ข้อความ|ย่อ|แปล/i.test(
    message,
  );
}

function privateBoundaryDestination(message: string): {
  labelTh: string;
  labelEn: string;
  href: string;
  topic: "plan" | "quota" | "records";
} {
  if (/quota|โควตา/i.test(message)) {
    return {
      labelTh: "เปิดสมอง AI",
      labelEn: "Open AI Brain",
      href: "/live/settings?section=brain",
      topic: "quota",
    };
  }
  if (/\b(plan|subscription|tier)\b|แพ็กเกจ/i.test(message)) {
    return {
      labelTh: "เปิดตั้งค่า",
      labelEn: "Open Settings",
      href: "/live/settings",
      topic: "plan",
    };
  }
  return {
    labelTh: "เปิดรายการที่เก็บไว้",
    labelEn: "Open collected records",
    href: "/live/items",
    topic: "records",
  };
}

function privateBoundaryText(
  topic: "plan" | "quota" | "records",
  href: string,
  lang: "th" | "en",
): string {
  if (topic === "plan") {
    return lang === "th"
      ? `แชตยังตรวจสอบแพ็กเกจของบัญชีให้ไม่ได้ในตอนนี้ — เจ้าของบัญชีตรวจดูได้ที่ ${href}`
      : `Chat cannot inspect account subscriptions in this phase — the account owner can check at ${href}`;
  }
  if (topic === "quota") {
    return lang === "th"
      ? `แชตยังตรวจสอบโควตาคงเหลือของบัญชีให้ไม่ได้ในตอนนี้ — ตรวจดูได้ที่ ${href}`
      : `Chat cannot check remaining account quota in this phase — you can check it at ${href}`;
  }
  return lang === "th"
    ? `แชตยังเปิดอ่านข้อมูลบันทึกหรือยอดขายของพื้นที่ทำงานไม่ได้ในตอนนี้ — ดูข้อมูลได้ที่ ${href}`
    : `Chat cannot read saved workspace records or sales in this phase — you can inspect them at ${href}`;
}

const PUBLIC_TERMS_CLARIFICATION = {
  th: "ช่วยพิมพ์คำค้นสาธารณะที่ต้องการใช้ เช่น ชื่อร้านและย่าน แล้วฉันจะแสดงคำค้นให้ยืนยันค่ะ",
  en: "Enter a public search phrase, such as the restaurant name and neighborhood. I’ll show the exact terms for you to confirm.",
};

const LOOKUP_RETRY = {
  detailTh: "เตรียมการค้นข้อมูลปัจจุบันไม่สำเร็จ ลองใหม่อีกครั้งค่ะ",
  detailEn: "I couldn’t prepare the lookup for current information. Please try again.",
};

const APPROVAL_RETRY = {
  detailTh: "ยืนยันคำค้นนี้ไม่ได้ กรุณาส่งคำถามอีกครั้งเพื่อดูคำค้นและยืนยันใหม่ค่ะ",
  detailEn:
    "I couldn’t validate this search approval. Send the question again to review and confirm the terms.",
};

const QUOTA_EXHAUSTED = {
  detailTh: "โควตาแชตของพื้นที่ทำงานในเดือนนี้ครบแล้ว — ลองใหม่อีกครั้งในเดือนหน้าค่ะ",
  detailEn: "This workspace's monthly chat quota is reached — please try again next month.",
};

const QUOTA_UNAVAILABLE = {
  detailTh: "ระบบตรวจสอบโควตาแชตไม่พร้อมใช้งานชั่วคราว — โปรดลองอีกครั้งในอีกสักครู่",
  detailEn: "Chat quota checking is temporarily unavailable — please try again shortly.",
};

const GUEST_QUOTA_EXHAUSTED = {
  detailTh: "โควตารายวันสำหรับผู้เยี่ยมชมครบแล้ว — โปรดลองอีกครั้งในวันพรุ่งนี้ค่ะ",
  detailEn: "Daily guest quota reached — please try again tomorrow.",
};

function workspaceGapText(
  gap: "denied" | "unavailable" | "empty" | "insufficient",
  lang: "th" | "en",
): string {
  const copy = {
    denied: {
      th: "แชตไม่มีสิทธิ์อ่านข้อมูลนี้ในพื้นที่ทำงานค่ะ",
      en: "Chat does not have access to these workspace records.",
    },
    unavailable: {
      th: "เปิดอ่านข้อมูลในพื้นที่ทำงานไม่สำเร็จ ลองใหม่อีกครั้งค่ะ",
      en: "The workspace lookup failed. Please try again.",
    },
    empty: {
      th: "ยังไม่พบรายการที่บันทึกไว้สำหรับคำถามนี้ค่ะ",
      en: "No saved records were found for this question.",
    },
    insufficient: {
      th: "ข้อมูลที่พบยังไม่พอยืนยันคำตอบค่ะ",
      en: "The records I found do not contain enough evidence to verify an answer.",
    },
  };
  return copy[gap][lang];
}

function countDatedPriceSources(evidence: RailEvidence[]): number {
  return new Set(
    evidence
      .filter(
        (item) =>
          item.kind === "workspace" &&
          Number.isFinite(Date.parse(item.publishedAt ?? "")) &&
          /\p{N}[\p{N}.,]*\s*(?:บาท|baht\b)|(?:\bTHB|\$|฿)\s*\p{N}/iu.test(item.content),
      )
      .map((item) => item.url ?? item.sourceId),
  ).size;
}

function toEvidenceView(evidence: RailEvidence): RailEvidenceView {
  return {
    id: evidence.id,
    sourceId: evidence.sourceId,
    kind: evidence.kind,
    title: evidence.title,
    url: evidence.url,
    checkedAt: evidence.checkedAt,
    excerpt: evidence.content.slice(0, 240),
  };
}

function evidenceReplyNames(evidence: readonly RailEvidence[]): string[] {
  return evidence.flatMap((item) => [item.title, item.content, item.sourceId]);
}

function sourceReplyNames(sources: readonly RailWebSource[]): string[] {
  return sources.flatMap((source) => [
    source.title,
    source.domain,
    source.excerpt ?? "",
    source.url,
  ]);
}

const PUBLIC_EVIDENCE_FINGERPRINT_MIN_LENGTH = 40;
const PUBLIC_EVIDENCE_HOST_ALIASES = ["www.", "m.", "mobile."];

/** Provisional publisher key from a screened HTTPS host; www/mobile aliases collapse. */
function provisionalPublisherKey(url: string): string | undefined {
  let hostname: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return undefined;
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return undefined;
  }
  hostname = hostname.replace(/\.$/, "");
  for (;;) {
    const alias = PUBLIC_EVIDENCE_HOST_ALIASES.find((prefix) => hostname.startsWith(prefix));
    if (!alias) break;
    hostname = hostname.slice(alias.length).replace(/\.$/, "");
  }
  return hostname || undefined;
}

/**
 * Fixed-size digest of the entire normalized excerpt, only for nontrivial
 * copied text. Normalization folds case, whitespace, and non-numeric
 * punctuation, but retains numeric signs and digit separators (decimal
 * points, thousands commas, percents) that change meaning — so excerpts
 * sharing a long prefix but differing later never share a fingerprint.
 */
function copiedExcerptFingerprint(excerpt: string): string | undefined {
  const normalized = excerpt
    .normalize("NFC")
    .replace(/[\u2212\u2010-\u2015]/gu, "-")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, (run, offset, fullText) => {
      const before = offset > 0 ? (fullText[offset - 1] as string) : "";
      const after = fullText[offset + run.length] ?? "";
      const digitBefore = /\p{N}/u.test(before);
      const digitAfter = /\p{N}/u.test(after);
      if (
        (run === "." || run === "," || run === "/") &&
        digitAfter &&
        (digitBefore || !/\p{L}/u.test(before))
      ) {
        return run;
      }
      if (
        run === "%" &&
        (digitBefore || (before === " " && /\p{N}/u.test(fullText[offset - 2] ?? "")))
      ) {
        return "%";
      }
      if (/^[-+]+$/u.test(run) && digitAfter) return run;
      return " ";
    })
    .replace(/\s+/gu, " ")
    .trim();
  if (normalized.length < PUBLIC_EVIDENCE_FINGERPRINT_MIN_LENGTH) return undefined;
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Attaches the conservative public-web receipt to each verified claim separately.
 * Only the claim's exact Wn IDs that map to screened sources with a nonempty
 * excerpt count — never workspace evidence, unreferenced hits, arbitrary model
 * IDs, or raw URLs from the question. Every current search result is treated
 * as authority-unproven, so corroboration is never emitted from this provider.
 */
function withGuestPublicEvidence(
  citations: readonly RailClaimCitation[],
  screenedSources: readonly RailWebSource[],
): RailClaimCitation[] {
  const sourceByEvidenceId = new Map<string, RailWebSource>();
  screenedSources.forEach((source, index) => {
    sourceByEvidenceId.set(`W${index + 1}`, source);
  });
  return citations.map((citation) => {
    // The Wn-keyed lookup rejects non-web IDs; the classifier itself
    // collapses duplicate IDs and returns no_evidence for an empty set.
    const entries: MarketClaimEvidence[] = [];
    for (const evidenceId of citation.evidenceIds) {
      const source = sourceByEvidenceId.get(evidenceId);
      if (!source?.excerpt?.trim()) continue;
      const publisherKey = provisionalPublisherKey(source.url);
      if (!publisherKey) continue;
      const contentFingerprint = copiedExcerptFingerprint(source.excerpt);
      entries.push({
        id: evidenceId,
        publisherKey,
        stance: "support",
        ...(contentFingerprint ? { contentFingerprint } : {}),
      });
    }
    const decision = classifyClaimEvidence(entries);
    const publicEvidence =
      decision.tier === "emerging"
        ? "one_group"
        : decision.tier === "unconfirmed"
          ? "independence_unverified"
          : undefined;
    return publicEvidence ? { ...citation, publicEvidence } : citation;
  });
}

function toolReplyNames(runs: readonly RailPlatformToolRun[]): string[] {
  return runs.flatMap((run) => [
    run.titleTh,
    run.titleEn,
    run.summaryTh,
    run.summaryEn,
    run.href ?? "",
  ]);
}

/** Localized, app-authored outcome used when model prose cannot be released. */
function localizedToolOutcome(
  runs: readonly RailPlatformToolRun[],
  lang: RailReplyLanguage,
): string {
  const summaries = runs
    .map((run) => (lang === "th" ? run.summaryTh : run.summaryEn))
    .filter((summary) => summary.trim().length > 0);
  return summaries.length ? summaries.join("\n") : REPLY_LANGUAGE_FALLBACK[lang];
}

export type RailPrivatePreparation = {
  evidence: RailEvidence[];
  toolEvents: Array<{ tool: RailToolName; ok: boolean; evidenceIds: string[]; code?: string }>;
  retrievalUnavailable?: boolean;
  scopeDenied?: boolean;
};

export function createSupportChatHandler(
  overrides: Partial<SupportChatDeps> = {},
): (request: Request) => Promise<Response> {
  const knowledgeRuntime = createRailKnowledgeRuntime();
  const deps: SupportChatDeps = {
    appVariant,
    resolveSession: resolveRailSession,
    callModel: callServerLlm,
    callModelStream: callServerLlmStream,
    searchWeb: searchPublicWeb,
    recordUsage: recordRailUsage,
    reserveBucketQuota,
    refundBucketQuota,
    reserveGuestQuota,
    knowledgeEnabled: railKnowledgeEnabled,
    prepareKnowledge: (input) => knowledgeRuntime.prepare(input),
    readFacts: readWorkspaceFacts,
    loadContextSnapshot: (input) =>
      import("@/lib/rail/context-snapshot").then((mod) => mod.readRailWorkspaceSnapshot(input)),
    loadBrain: () => import("@/lib/rail/brain-store").then((mod) => mod.readJarvisBrain()),
    executeTool: (name, args, ctx, customRegistry) =>
      import("@/lib/rail/platform-tools").then((mod) =>
        mod.executePlatformTool(name, args, ctx, customRegistry),
      ),
    resolveOwnerId: () =>
      writeScope()
        .then((scope) => scope.ownerId)
        .catch(() => null),
    isOpenAccessForRequest:
      typeof isOpenAccessForRequest === "function" ? isOpenAccessForRequest : async () => true,
    ...overrides,
  };

  const guestLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.guest);
  const memberLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.member);
  const inFlight = new InFlightGuard();
  const staticInquiryCache = new StaticInquiryCache<Omit<StaticInquiryHit, "cached">>();
  const searchApproval = createRailSearchApproval(deps.approvalSigningKey, deps.approvalNow);

  // biome-ignore lint/correctness/noComponentHookFactories: this factory returns an HTTP POST handler, not a React component.
  return async function POST(request: Request): Promise<Response> {
    if (deps.appVariant() !== "prod") {
      return jsonError(
        404,
        "not_found",
        "แชตนี้ใช้ได้เฉพาะ production",
        "Chat is available on production only.",
      );
    }
    if (!isSameOrigin(request)) {
      return jsonError(403, "forbidden", "คำขอไม่ถูกต้อง", "Invalid request origin.");
    }
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_BODY_BYTES) {
      return jsonError(413, "invalid_request", "ข้อความยาวเกินกำหนด", "Request is too large.");
    }
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return jsonError(413, "invalid_request", "ข้อความยาวเกินกำหนด", "Request is too large.");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return jsonError(400, "invalid_request", "คำขอไม่ถูกต้อง", "Invalid request.");
    }
    const checked = validateChatRequest(payload);
    if (!checked.ok) {
      return jsonError(
        400,
        "invalid_request",
        "พิมพ์คำถามไม่เกิน 2,000 ตัวอักษรแล้วลองใหม่",
        "Keep the question under 2,000 characters and try again.",
      );
    }
    // An approved/declined turn carries the original question separately from its visible confirmation.
    const session = await deps.resolveSession();
    const resolvedScope = scopeKey({
      variant: "prod",
      accountId: session.accountId,
      workspaceId: session.workspaceId,
    });
    const clientScope = request.headers.get("x-rail-scope");
    if (clientScope && clientScope !== resolvedScope) {
      return jsonError(
        401,
        "session_expired",
        "สิทธิ์หรือพื้นที่ทำงานเปลี่ยนไประหว่างแชต — เริ่มบทสนทนาใหม่แล้วลองอีกครั้ง",
        "Your session or workspace changed during chat — start a new conversation and try again.",
      );
    }
    const member =
      session.mode === "member" &&
      Boolean(session.accountId && session.workspaceId && session.role);
    const focusMode = member && checked.mode === "workspace";
    const approvalQuestion = checked.webDecision ? checked.approvalFor : undefined;
    const previousReply = checked.history.at(-1);
    const previousQuestion = checked.history.at(-2);
    const publicPhrase =
      focusMode &&
      !checked.webDecision &&
      !isRailPause(checked.message) &&
      previousReply?.role === "assistant" &&
      Object.values(PUBLIC_TERMS_CLARIFICATION).some((copy) =>
        previousReply.content.endsWith(copy),
      ) &&
      previousQuestion?.role === "user"
        ? checked.message
        : null;
    const effectiveMessage =
      approvalQuestion ?? (publicPhrase ? previousQuestion?.content : undefined) ?? checked.message;
    const requestedLang = (payload as { lang?: unknown }).lang;
    const lang = resolveReplyLanguage(effectiveMessage, requestedLang);
    const ip = clientIpKey(request.headers);
    const limiter = member ? memberLimiter : guestLimiter;
    const burstKey = member ? `member:${session.accountId}` : `ip:${ip}`;
    const flightKey = member
      ? `member:${session.accountId}`
      : `guest:${guestSessionId(request) ?? ip}`;
    const rate = limiter.take(burstKey);
    if (!rate.allowed) {
      return jsonError(
        429,
        "rate_limited",
        `มีคำขอถี่เกินไป — ลองใหม่ในอีก ${rate.retryAfterSec} วินาที`,
        `Too many requests — try again in ${rate.retryAfterSec} seconds.`,
        rate.retryAfterSec,
      );
    }
    if (!inFlight.acquire(flightKey)) {
      return jsonError(
        429,
        "busy",
        "คำตอบก่อนหน้ายังไม่เสร็จ — รอสักครู่แล้วลองใหม่",
        "The previous answer is still running — wait a moment and try again.",
        5,
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const send = (event: RailChatEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(encodeSseEvent(event)));
          } catch {
            closed = true;
          }
        };
        const finish = () => {
          if (!closed) {
            try {
              controller.close();
            } catch {
              // already closed by the client
            }
          }
          closed = true;
        };

        const abort = () => {
          closed = true;
        };
        request.signal.addEventListener("abort", abort, { once: true });

        let quotaReserved = false;
        let quotaCompleted = false;
        const ensureWidgetQuota = async (): Promise<boolean> => {
          if (quotaReserved) return true;
          if (member) {
            let reservation: Awaited<ReturnType<typeof deps.reserveBucketQuota>>;
            try {
              reservation = await deps.reserveBucketQuota("chat", session.workspaceId ?? undefined);
            } catch {
              send({ type: "error", code: "quota_unavailable", ...QUOTA_UNAVAILABLE });
              send({ type: "done" });
              return false;
            }
            if (!reservation.allowed) {
              send({ type: "error", code: "quota_exhausted", ...QUOTA_EXHAUSTED });
              send({ type: "done" });
              return false;
            }
            quotaReserved = true;
            return true;
          }
          let allowed: boolean;
          try {
            allowed = await deps.reserveGuestQuota(hashGuestIp(ip), guestQuotaDay());
          } catch {
            send({ type: "error", code: "quota_unavailable", ...QUOTA_UNAVAILABLE });
            send({ type: "done" });
            return false;
          }
          if (!allowed) {
            send({ type: "error", code: "quota_exhausted", ...GUEST_QUOTA_EXHAUSTED });
            send({ type: "done" });
            return false;
          }
          quotaReserved = true;
          return true;
        };

        try {
          if (request.signal.aborted) return;

          let approvedTerms: string | null = null;
          if (checked.webDecision) {
            if (!focusMode || !approvalQuestion) {
              send({ type: "error", code: "invalid_request", ...APPROVAL_RETRY });
              send({ type: "done" });
              return;
            }
            if (checked.webDecision === "decline") {
              send({
                type: "delta",
                text: lang === "th" ? "ยกเลิกการค้นเว็บแล้วค่ะ" : "I’ll end this search here.",
              });
              send({ type: "done" });
              return;
            }
            approvedTerms = searchApproval.verify(
              checked.approvalTicket,
              approvalQuestion,
              session,
            );
            if (!approvedTerms) {
              send({ type: "error", code: "invalid_request", ...APPROVAL_RETRY });
              send({ type: "done" });
              return;
            }
          }

          if (isRailPause(effectiveMessage)) {
            send({ type: "delta", text: lang === "th" ? "ได้ค่ะ" : "Of course." });
            send({ type: "done" });
            return;
          }

          // Stage 1: Safety screening before shortcuts, retrieval, or generation.
          const safety = await assessRailRequest(
            {
              message: effectiveMessage,
              history: checked.history as RailTurn[],
              lang,
            },
            deps.screenRequest,
          );
          if (safety.kind === "refuse" || safety.kind === "unavailable") {
            send({ type: "delta", text: lang === "th" ? safety.textTh : safety.textEn });
            send({ type: "done" });
            return;
          }
          const activeMessage = safety.kind === "mixed" ? safety.safePrompt : effectiveMessage;
          const mixedPrefix =
            safety.kind === "mixed"
              ? `${lang === "th" ? safety.boundaryTh : safety.boundaryEn}\n\n`
              : "";

          // Write-confirmation authority is the literal current request
          // message only: a safety rewrite, structured web approval, or
          // public-search phrase can never satisfy it, even with a token.
          const trustedCurrentUserText =
            safety.kind === "allow" && !checked.webDecision ? checked.message : "";
          const writeCommand =
            safety.kind === "allow" && !checked.webDecision
              ? parseWriteConfirmationCommand(checked.message)
              : null;
          // Server-resolved write capability, rechecked on this turn only.
          // No fallback owner/role ever grants a binding; shared Open Access
          // (one impersonated owner for every visitor) blocks chat writes.
          let writeCapabilityPromise: Promise<{
            canWrite: boolean;
            ownerId: string | null;
            signInRequired: boolean;
          }> | null = null;
          const resolveWriteCapability = () => {
            writeCapabilityPromise ??= (async () => {
              const resolvedOwnerId = member
                ? trimmedServerId(await deps.resolveOwnerId().catch(() => null))
                : null;
              const sharedOpenAccess = member
                ? await resolveSharedOpenAccess(deps.isOpenAccessForRequest)
                : false;
              return {
                canWrite: Boolean(
                  session.signedIn &&
                    member &&
                    session.workspaceId &&
                    session.accountId &&
                    isWritableWriteRole(session.role) &&
                    !sharedOpenAccess &&
                    resolvedOwnerId,
                ),
                ownerId: resolvedOwnerId,
                signInRequired: Boolean(!session.signedIn || sharedOpenAccess || !resolvedOwnerId),
              };
            })();
            return writeCapabilityPromise;
          };

          // Exact confirm/cancel text routes deterministically here: no
          // model call, no quota charge, independent of turn classification.
          if (writeCommand) {
            const capability = await resolveWriteCapability();
            if (!capability.canWrite || !capability.ownerId) {
              send({
                type: "delta",
                text: capability.signInRequired
                  ? WRITE_SIGN_IN_REQUIRED[lang]
                  : formatWriteConfirmationRefusal(lang),
              });
              send({ type: "done" });
              return;
            }
            const { runOpenRailyTurn } = await import("@/lib/rail/open-chat");
            const result = await runOpenRailyTurn({
              message: checked.message,
              history: checked.history as RailTurn[],
              pageContext: checked.pageContext ?? null,
              lang,
              member: true,
              canWrite: true,
              callModelStream: deps.callModelStream,
              executeTool: deps.executeTool,
              loadContextSnapshot: deps.loadContextSnapshot,
              loadBrain: deps.loadBrain,
              toolContext: {
                workspaceId: session.workspaceId ?? "",
                ownerId: capability.ownerId,
                accountId: session.accountId ?? "",
                role: session.role ?? "viewer",
                lang,
                surface: "widget",
                signal: request.signal,
              },
              trustedCurrentUserText: checked.message,
              signal: request.signal,
              onToolStart: () => {
                if (!request.signal.aborted) {
                  send({ type: "status", phase: "running_tool", ...STATUS_COPY.running_tool });
                }
              },
            });
            if (request.signal.aborted) return;
            const confirmedEffects = new Set<string>();
            for (const run of result.toolRuns) {
              send({ type: "platform_tool", run });
              if (run.dashboardEffect !== "none") confirmedEffects.add(run.dashboardEffect);
            }
            if (!result.ok) {
              send({
                type: "error",
                code: result.code === "rate_limited" ? "rate_limited" : "provider_outage",
                detailTh:
                  result.code === "rate_limited"
                    ? "ผู้ให้บริการ AI กำลังจำกัดการเรียก — ลองใหม่ในอีกสักครู่"
                    : "ผู้ให้บริการ AI ไม่พร้อมใช้งานชั่วคราว — ลองใหม่อีกครั้ง",
                detailEn:
                  result.code === "rate_limited"
                    ? "The AI provider is rate limiting right now — try again shortly."
                    : "The AI provider is temporarily unavailable — try again shortly.",
              });
              send({ type: "done" });
              return;
            }
            // This branch runs only on the separately verified exact command
            // path, where the loop returns before any model call: with no
            // tool runs its text is the loop's own refusal/cancellation and
            // is sent as-is. Executed tool summaries still pass screening.
            let confirmedReplyText: string;
            if (result.toolRuns.length === 0) {
              confirmedReplyText = result.text;
            } else {
              const screened = screenOutgoingReply(result.text);
              confirmedReplyText = localizedToolOutcome(result.toolRuns, lang);
              if (screened.ok) {
                const check = validateReplyLanguage(screened.text, lang, {
                  request: checked.message,
                  history: checked.history as RailTurn[],
                  evidence: toolReplyNames(result.toolRuns),
                });
                if (check.ok) confirmedReplyText = screened.text;
              }
            }
            send({ type: "delta", text: `${mixedPrefix}${confirmedReplyText}` });
            if (confirmedEffects.size)
              send({ type: "dashboard_sync", effects: [...confirmedEffects] });
            send({ type: "done" });
            return;
          }

          // Stage 2: Escalation guard (phase one strips workspace names from handoff summary).
          const escalation = analyzeEscalation(activeMessage, checked.history);
          if (escalation.shouldEscalate && escalation.reason) {
            send({ type: "status", phase: "escalating", ...STATUS_COPY.escalating });
            const summaryLines = buildThreeLineSummary({
              reason: escalation.reason,
              message: activeMessage,
              history: checked.history as RailTurn[],
              lang,
            });
            const handoff = buildHandoffPayload({
              reason: escalation.reason,
              summaryLines,
            });
            const reply = buildEscalationReply(handoff, lang);
            send({ type: "handoff", handoff });
            send({ type: "delta", text: `${mixedPrefix}${reply.text}` });
            if (reply.actions.length) send({ type: "actions", actions: reply.actions });
            send({ type: "done" });
            return;
          }

          // One routing decision for the default (Widget) path: conversation
          // turns stay a light open turn, action turns keep the Jarvis loop,
          // and factual turns fall through to the scoped-evidence pipeline
          // below. Approvals and pending public-search phrases always take
          // the established evidence path.
          const turnRoute = routeRailTurn({
            message: activeMessage,
            history: checked.history as RailTurn[],
          });

          if (checked.openChat && !checked.webDecision && !publicPhrase) {
            // Pure salutation: safety and escalation above already ran. Mixed
            // safety verdicts keep the guarded path below (their safePrompt can
            // be only a greeting). Approvals and pending public-search phrases
            // are continuations of an earlier turn, so they never take this
            // local path. No quota is reserved.
            const greetingReply =
              safety.kind === "allow" && !checked.webDecision && !publicPhrase
                ? pureGreetingReply(activeMessage)
                : null;
            if (greetingReply) {
              send({ type: "delta", text: `${mixedPrefix}${greetingReply}` });
              send({ type: "done" });
              return;
            }

            // Guarded fast-path: identical verified guidance as the legacy stages,
            // without a model call, only for short non-actionable questions.
            const openIntent = classifyRailIntent(activeMessage);
            const openNavigation = navigationFastPathReply(activeMessage);
            const openWriting = looksLikeWriting(activeMessage);
            const openPrivate = isPrivateAccountOrWorkspaceQuestion(activeMessage);
            const hasActionVerb =
              /\b(check|save|create|add|update|sweep|record|search|publish)\b|เช็ค|บันทึก|สร้าง|เพิ่ม|อัปเดต|กวาด|ค้นหา|เผยแพร่/i.test(
                activeMessage,
              );
            const hasUrl = /http:\/\/|https:\/\/|www\./i.test(activeMessage);
            if (
              activeMessage.length <= 80 &&
              !hasUrl &&
              !hasActionVerb &&
              !openWriting &&
              !openPrivate &&
              openIntent.kind !== "web"
            ) {
              if (openNavigation && isNavigationIntent(activeMessage)) {
                if (openNavigation.dest.id === "monitor") {
                  const monitor = productKnowledgeReply("What is Price Monitor?", lang);
                  if (monitor) {
                    send({ type: "delta", text: `${mixedPrefix}${monitor.text}` });
                    send({ type: "done" });
                    return;
                  }
                }
                const href = openNavigation.dest.section
                  ? `/live/settings?section=${openNavigation.dest.section}${openNavigation.dest.hash ? `#${openNavigation.dest.hash}` : ""}`
                  : `${openNavigation.dest.path}${openNavigation.dest.hash ? `#${openNavigation.dest.hash}` : ""}`;
                send({
                  type: "delta",
                  text: `${mixedPrefix}${lang === "th" ? openNavigation.textTh : openNavigation.textEn}`,
                });
                send({
                  type: "actions",
                  actions: [
                    {
                      kind: "link",
                      labelTh: `เปิด ${openNavigation.dest.labelTh}`,
                      labelEn: `Open ${openNavigation.dest.labelEn}`,
                      href,
                    },
                  ],
                });
                send({ type: "done" });
                return;
              }

              const staticHit = resolveStaticInquiry(activeMessage, lang, staticInquiryCache);
              if (staticHit) {
                send({ type: "cache_hit", key: staticHit.cacheKey, category: staticHit.category });
                send({ type: "delta", text: `${mixedPrefix}${staticHit.text}` });
                if (staticHit.actions.length) send({ type: "actions", actions: staticHit.actions });
                send({ type: "done" });
                return;
              }

              const product = productKnowledgeReply(activeMessage, lang);
              if (product) {
                const cacheKey = `product:${lang}:${product.href}`;
                send({ type: "cache_hit", key: cacheKey, category: "product_knowledge" });
                send({ type: "delta", text: `${mixedPrefix}${product.text}` });
                send({
                  type: "actions",
                  actions: [
                    {
                      kind: "link",
                      labelTh: "เปิดหน้าที่เกี่ยวข้อง",
                      labelEn: "Open the related page",
                      href: product.href,
                    },
                  ],
                });
                send({ type: "done" });
                return;
              }
            }
          }

          if (
            checked.openChat &&
            !checked.webDecision &&
            !publicPhrase &&
            turnRoute.kind !== "factual"
          ) {
            if (!(await ensureWidgetQuota())) return;

            const effects = new Set<string>();
            send({
              type: "status",
              phase: turnRoute.kind === "conversation" ? "thinking" : "reading_workspace",
              textTh:
                turnRoute.kind === "conversation"
                  ? STATUS_COPY.thinking.textTh
                  : member
                    ? "กำลังอ่านบริบทและข้อมูลงาน"
                    : "กำลังอ่านบริบทของหน้า",
              textEn:
                turnRoute.kind === "conversation"
                  ? STATUS_COPY.thinking.textEn
                  : member
                    ? "Reading your context and workspace"
                    : "Reading the page context",
            });
            // Pure conversation turns need no owner/capability lookup: they
            // expose no tools, so they run with no write binding at all.
            const capability =
              turnRoute.kind === "action"
                ? await resolveWriteCapability()
                : { canWrite: false, ownerId: null, signInRequired: false };
            const ownerId = capability.ownerId ?? session.accountId ?? "";
            const startedAt = Date.now();
            const { runOpenRailyTurn } = await import("@/lib/rail/open-chat");
            const result = await runOpenRailyTurn({
              message: activeMessage,
              history: checked.history as RailTurn[],
              pageContext: checked.pageContext ?? null,
              lang,
              member: member && Boolean(session.workspaceId),
              canWrite: capability.canWrite,
              callModelStream: deps.callModelStream,
              executeTool: deps.executeTool,
              loadContextSnapshot: deps.loadContextSnapshot,
              loadBrain: deps.loadBrain,
              toolContext: {
                workspaceId: session.workspaceId ?? "",
                ownerId,
                accountId: session.accountId ?? "",
                role: session.role ?? "viewer",
                lang,
                surface: capability.canWrite ? "widget" : undefined,
                signal: request.signal,
              },
              trustedCurrentUserText,
              signal: request.signal,
              onToolStart: () => {
                if (!request.signal.aborted) {
                  send({ type: "status", phase: "running_tool", ...STATUS_COPY.running_tool });
                }
              },
            });
            if (request.signal.aborted) return;

            for (const run of result.toolRuns) {
              send({ type: "platform_tool", run });
              if (run.dashboardEffect !== "none") effects.add(run.dashboardEffect);
            }

            if (!result.ok) {
              send({
                type: "error",
                code: result.code === "rate_limited" ? "rate_limited" : "provider_outage",
                detailTh:
                  result.code === "rate_limited"
                    ? "ผู้ให้บริการ AI กำลังจำกัดการเรียก — ลองใหม่ในอีกสักครู่"
                    : "ผู้ให้บริการ AI ไม่พร้อมใช้งานชั่วคราว — ลองใหม่อีกครั้ง",
                detailEn:
                  result.code === "rate_limited"
                    ? "The AI provider is rate limiting right now — try again shortly."
                    : "The AI provider is temporarily unavailable — try again shortly.",
              });
              send({ type: "done" });
              return;
            }

            quotaCompleted = true;
            await Promise.allSettled([
              deps.recordUsage({
                workspaceId: session.workspaceId ?? undefined,
                accountId: session.accountId ?? undefined,
                operation: "model",
                units:
                  result.usage?.totalTokens ??
                  (result.usage?.promptTokens ?? 0) + (result.usage?.completionTokens ?? 0),
                latencyMs: Math.max(0, Date.now() - startedAt),
              }),
            ]);

            const screened = screenOutgoingReply(result.text);
            const fallback = localizedToolOutcome(result.toolRuns, lang);
            let replyText = fallback;
            if (screened.ok) {
              const check = validateReplyLanguage(screened.text, lang, {
                request: activeMessage,
                history: checked.history as RailTurn[],
                evidence: [
                  ...toolReplyNames(result.toolRuns),
                  ...(checked.pageContext
                    ? Object.values(checked.pageContext).filter(
                        (value): value is string => typeof value === "string",
                      )
                    : []),
                ],
              });
              if (check.ok) {
                replyText = screened.text;
                if (
                  replyText === screened.text &&
                  result.toolRuns.length === 0 &&
                  ACTION_TOOL_INTENT_RE.test(activeMessage) &&
                  ACTION_CLAIM_RE.test(replyText)
                ) {
                  replyText = `${replyText}\n\n${lang === "th" ? HONESTY_FOOTNOTE_TH : HONESTY_FOOTNOTE_EN}`;
                }
              }
            }
            // Post-screening wording only: a screened refusal on a turn whose
            // write capability was blocked by shared Open Access or an
            // unresolved owner reads as sign-in required. No check is bypassed.
            if (capability.signInRequired && isWriteRefusalText(replyText, lang)) {
              replyText = WRITE_SIGN_IN_REQUIRED[lang];
            }
            send({
              type: "delta",
              text: `${mixedPrefix}${replyText}`,
            });
            if (effects.size) send({ type: "dashboard_sync", effects: [...effects] });
            send({ type: "done" });
            return;
          }

          // Short continuations retrieve with their earlier referent; public
          // search terms below still come from the current message only.
          const retrievalMessage = turnRoute.priorUserMessage
            ? `${turnRoute.priorUserMessage} ${activeMessage}`
            : activeMessage;
          const priorPrivateQuestion = Boolean(
            turnRoute.priorUserMessage &&
              isPrivateAccountOrWorkspaceQuestion(turnRoute.priorUserMessage) &&
              !isPublicOfferComparison(turnRoute.priorUserMessage),
          );
          const intent = classifyRailIntent(retrievalMessage);
          const navigation = navigationFastPathReply(activeMessage);
          const writing = looksLikeWriting(activeMessage);
          const arithmeticOnly = isConversationArithmeticQuestion(activeMessage, checked.history);
          const privateQuestion = isPrivateAccountOrWorkspaceQuestion(activeMessage);
          const offerComparison = isPublicOfferComparison(activeMessage);
          const guidance = asksForPracticalGuidance(activeMessage);
          const optOut = wantsWebOptOut(activeMessage);
          const currentFacts = needsCurrentPublicFacts(activeMessage);
          const subscription =
            (privateQuestion || priorPrivateQuestion) &&
            asksForAccountSubscription(retrievalMessage);
          // Purely workspace/private reads — including private creative
          // drafting and private continuations — never propose a public
          // search. Explicit mixed public-offer comparisons are excluded so
          // their established public flow is preserved.
          const privateOnly =
            !arithmeticOnly &&
            !guidance &&
            (privateQuestion || priorPrivateQuestion) &&
            !offerComparison;
          // Default Widget factual turns must be grounded: below, they need
          // meaningful screened evidence plus the shared verifier, or they
          // abstain deterministically. Legacy (non-openChat) turns are exempt.
          const widgetFactual = Boolean(
            checked.openChat &&
              turnRoute.kind === "factual" &&
              !checked.webDecision &&
              !publicPhrase,
          );

          // Stage 3: Goal / prediction boundary.
          if (isGoalOrPredictionQuestion(activeMessage)) {
            send({
              type: "delta",
              text:
                lang === "th"
                  ? `${mixedPrefix}ฉันตอบจากข้อมูลสาธารณะและข้อมูลที่คุณให้ในบทสนทนานี้เท่านั้น — ไม่มีการตั้งเป้าหมายหรือพยากรณ์แนวโน้ม ดูรายการที่เก็บไว้ได้ที่ /live/items`
                  : `${mixedPrefix}I answer from public evidence and details you share in this chat only — no goals or trend predictions. You can inspect collected records at /live/items`,
            });
            send({
              type: "actions",
              actions: [
                {
                  kind: "link",
                  labelTh: "เปิดรายการที่เก็บไว้",
                  labelEn: "Open collected records",
                  href: "/live/items",
                },
              ],
            });
            send({ type: "done" });
            return;
          }

          // Stage 4: Product navigation fast-path (identical verified guidance for guests and members).
          if (
            navigation &&
            isNavigationIntent(activeMessage) &&
            intent.kind !== "web" &&
            !writing
          ) {
            if (navigation.dest.id === "monitor") {
              const monitor = productKnowledgeReply("What is Price Monitor?", lang);
              if (monitor) {
                send({ type: "delta", text: `${mixedPrefix}${monitor.text}` });
                send({ type: "done" });
                return;
              }
            }
            const href = navigation.dest.section
              ? `/live/settings?section=${navigation.dest.section}${navigation.dest.hash ? `#${navigation.dest.hash}` : ""}`
              : `${navigation.dest.path}${navigation.dest.hash ? `#${navigation.dest.hash}` : ""}`;
            send({
              type: "delta",
              text: `${mixedPrefix}${lang === "th" ? navigation.textTh : navigation.textEn}`,
            });
            send({
              type: "actions",
              actions: [
                {
                  kind: "link",
                  labelTh: `เปิด ${navigation.dest.labelTh}`,
                  labelEn: `Open ${navigation.dest.labelEn}`,
                  href,
                },
              ],
            });
            send({ type: "done" });
            return;
          }

          // Stage 5: Static inquiry cache & product-knowledge fast-path (zero LLM latency).
          if (!approvedTerms && !publicPhrase && !writing && !privateQuestion && !guidance) {
            const staticHit = resolveStaticInquiry(activeMessage, lang, staticInquiryCache);
            if (staticHit) {
              send({ type: "cache_hit", key: staticHit.cacheKey, category: staticHit.category });
              send({ type: "delta", text: `${mixedPrefix}${staticHit.text}` });
              if (staticHit.actions.length) send({ type: "actions", actions: staticHit.actions });
              send({ type: "done" });
              return;
            }
          }

          const product = productKnowledgeReply(activeMessage, lang);
          if (
            product &&
            !approvedTerms &&
            !publicPhrase &&
            !writing &&
            !privateQuestion &&
            !guidance
          ) {
            const cacheKey = `product:${lang}:${product.href}`;
            send({ type: "cache_hit", key: cacheKey, category: "product_knowledge" });
            send({ type: "delta", text: `${mixedPrefix}${product.text}` });
            send({
              type: "actions",
              actions: [
                {
                  kind: "link",
                  labelTh: "เปิดหน้าที่เกี่ยวข้อง",
                  labelEn: "Open the related page",
                  href: product.href,
                },
              ],
            });
            send({ type: "done" });
            return;
          }

          const canProposePublicSearch = focusMode && !privateOnly && !optOut;
          const scopeValues = [session.workspaceName, session.workspaceId, session.accountId];
          const publicInput = buildPublicSearchQuery(publicPhrase ?? activeMessage, scopeValues);
          const sendText = (value: string) => send({ type: "delta", text: mixedPrefix + value });
          const proposeSearch = (terms: string | null, gap?: string) => {
            if (gap) sendText(`${gap}\n\n`);
            if (!terms) {
              send({ type: "delta", text: PUBLIC_TERMS_CLARIFICATION[lang] });
            } else {
              const approvalTicket = searchApproval.issue(effectiveMessage, terms, session);
              if (!approvalTicket) {
                send({ type: "error", code: "search_failed", ...LOOKUP_RETRY });
              } else {
                send({
                  type: "permission_request",
                  question: effectiveMessage,
                  publicTerms: terms,
                  approvalTicket,
                  textTh: "ต้องการค้นเว็บด้วยคำค้นนี้ไหมคะ",
                  textEn: "Search the web using these terms?",
                });
              }
            }
            send({ type: "done" });
          };

          let privateEvidence: RailEvidence[] = [];
          let privateScope: RailRetrievalScope | null = null;
          let workspaceGap: Parameters<typeof workspaceGapText>[0] = "empty";
          const quotaQuestion = privateOnly && /\bquota\b|โควตา/i.test(retrievalMessage);
          const needsWorkspace =
            privateOnly ||
            (!writing &&
              !arithmeticOnly &&
              !guidance &&
              ((focusMode &&
                !approvedTerms &&
                !publicPhrase &&
                (intent.kind !== "general" || currentFacts)) ||
                (offerComparison && (focusMode || privateQuestion))));

          if (needsWorkspace) {
            const topics = intent.topics;
            const eligible =
              member &&
              session.workspaceId &&
              session.role &&
              session.role !== "viewer" &&
              deps.knowledgeEnabled({ accountId: session.accountId, role: session.role });
            if (
              subscription ||
              quotaQuestion ||
              !eligible ||
              !session.workspaceId ||
              !session.role
            ) {
              workspaceGap = "denied";
            } else {
              privateScope = {
                mode: "member",
                workspaceId: session.workspaceId,
                accountId: session.accountId,
                role: session.role,
              };
              send({
                type: "status",
                phase: "reading_workspace",
                textTh: "กำลังอ่านข้อมูลพื้นที่ทำงาน",
                textEn: "Reading workspace records",
              });
              const [knowledge, factsResult] = await Promise.allSettled([
                deps.prepareKnowledge({
                  message: retrievalMessage,
                  scope: privateScope,
                  lang,
                  topics,
                  signal: request.signal,
                }),
                topics.length ? deps.readFacts(topics, privateScope, request.signal) : undefined,
              ]);
              const prepared = knowledge.status === "fulfilled" ? knowledge.value : null;
              const facts = factsResult.status === "fulfilled" ? factsResult.value : undefined;
              const denied =
                prepared?.scopeDenied ||
                prepared?.toolEvents.some((event) => event.code === "unauthorized") ||
                Boolean(facts?.denied?.length);
              const failed =
                knowledge.status === "rejected" ||
                factsResult.status === "rejected" ||
                prepared?.retrievalUnavailable ||
                prepared?.toolEvents.some((event) => event.code === "unavailable") ||
                Object.values(facts ?? {}).some(
                  (fact) =>
                    typeof fact === "object" &&
                    fact !== null &&
                    "status" in fact &&
                    fact.status === "error",
                );
              workspaceGap = denied ? "denied" : failed ? "unavailable" : "empty";

              const workspaceId = privateScope.workspaceId as string;
              // A denied scope drops every candidate — including reader
              // payloads returned alongside the denial — before any evidence
              // event or model call. Mixed public-offer turns can still use
              // the sanitized public path below, with no denied evidence.
              const scopedEvidence = denied
                ? []
                : (prepared?.evidence ?? []).filter(
                    (item) => item.kind === "workspace" && item.workspaceId === workspaceId,
                  );
              const readerEvidence =
                denied || !facts ? [] : workspaceFactsEvidence(facts, workspaceId);
              const candidates = [...scopedEvidence, ...readerEvidence];
              const deduped = [...new Map(candidates.map((item) => [item.id, item])).values()];
              privateEvidence = screenEvidence(deduped);
              if (deduped.length) workspaceGap = "insufficient";
              const evidenceIds = new Set(privateEvidence.map((item) => item.id));
              for (const event of prepared?.toolEvents ?? []) {
                send({
                  type: "tool_result",
                  ...event,
                  evidenceIds: event.evidenceIds.filter((id) => evidenceIds.has(id)),
                });
              }
              if (privateEvidence.length) {
                send({ type: "knowledge", evidence: privateEvidence.map(toEvidenceView) });
              }
            }

            if (privateOnly && !privateEvidence.length) {
              const dest = privateBoundaryDestination(retrievalMessage);
              sendText(
                subscription || quotaQuestion
                  ? privateBoundaryText(dest.topic, dest.href, lang)
                  : workspaceGapText(workspaceGap, lang),
              );
              send({
                type: "actions",
                actions: [
                  { kind: "link", labelTh: dest.labelTh, labelEn: dest.labelEn, href: dest.href },
                ],
              });
              send({ type: "done" });
              return;
            }
          }

          const partialWorkspaceEvidence =
            offerComparison &&
            privateEvidence.length > 0 &&
            countDatedPriceSources(privateEvidence) < 2;
          let searchQuery = approvedTerms;
          let publicTerms = publicInput;
          if (publicPhrase && !approvedTerms && canProposePublicSearch) {
            proposeSearch(publicTerms);
            return;
          }
          if (
            !approvedTerms &&
            !privateEvidence.length &&
            !privateOnly &&
            !optOut &&
            !writing &&
            !arithmeticOnly &&
            !guidance
          ) {
            let needsWeb = intent.wantsWeb;
            if (
              !needsWeb &&
              (currentFacts || (intent.kind === "general" && /\?/.test(activeMessage)))
            ) {
              if (!(await ensureWidgetQuota())) return;
              const decision = await decidePublicSearchWithModel(
                { message: activeMessage, history: checked.history, lang },
                deps.callModel,
              );
              if (request.signal.aborted) return;
              if (decision.malformed && currentFacts) {
                send({
                  type: "error",
                  code: decision.timeout ? "timeout" : "search_failed",
                  ...LOOKUP_RETRY,
                });
                send({ type: "done" });
                return;
              }
              if (!decision.malformed) quotaCompleted = true;
              needsWeb = decision.needsWeb || currentFacts;
              if (decision.publicQuery && publicInput) {
                const proposed = buildPublicSearchQuery(decision.publicQuery, scopeValues);
                const publicWords = new Set(publicInput.toLowerCase().split(" "));
                if (
                  proposed
                    ?.toLowerCase()
                    .split(" ")
                    .every((word) => publicWords.has(word))
                ) {
                  publicTerms = proposed;
                }
              }
              if (decision.clarification && !needsWeb) {
                const screenedClarification = screenOutgoingReply(decision.clarification);
                let clarification = CLARIFICATION_LANGUAGE_FALLBACK[lang];
                if (screenedClarification.ok) {
                  const check = validateReplyLanguage(screenedClarification.text, lang, {
                    request: activeMessage,
                    history: checked.history as RailTurn[],
                  });
                  if (check.ok) clarification = screenedClarification.text;
                }
                sendText(clarification);
                send({ type: "done" });
                return;
              }
            }
            if (needsWeb) {
              if (canProposePublicSearch) {
                proposeSearch(
                  publicTerms,
                  needsWorkspace ? workspaceGapText(workspaceGap, lang) : undefined,
                );
                return;
              }
              searchQuery = publicTerms;
              if (!searchQuery) {
                sendText(PUBLIC_TERMS_CLARIFICATION[lang]);
                send({ type: "done" });
                return;
              }
            }
          }

          if (request.signal.aborted) return;

          if (currentFacts && optOut && !privateEvidence.length && !writing && !arithmeticOnly) {
            sendText(
              lang === "th"
                ? "ฉันยังยืนยันข้อมูลปัจจุบันไม่ได้จากหลักฐานที่มีค่ะ"
                : "I can’t verify the current information from the available evidence.",
            );
            send({ type: "done" });
            return;
          }

          const searchStartedAt = Date.now();
          let screenedSources: ReturnType<typeof screenWebSources> = [];
          let webSearchFailed = false;
          if (searchQuery) {
            send({ type: "status", phase: "searching_web", ...STATUS_COPY.searching_web });
            const search = await deps.searchWeb(searchQuery, {
              timeoutMs: RAIL_WEB_TIMEOUT_MS,
              signal: request.signal,
            });
            await Promise.allSettled([
              deps.recordUsage({
                workspaceId: session.workspaceId ?? undefined,
                accountId: session.accountId ?? undefined,
                operation: "web",
                units: search.status === "ok" ? search.sources.length : 0,
                latencyMs: Math.max(0, Date.now() - searchStartedAt),
              }),
            ]);
            if (search.status === "ok") {
              screenedSources = screenWebSources(search.sources);
              send({ type: "web_sources", sources: screenedSources });
            } else {
              webSearchFailed = true;
              send({ type: "web_sources", sources: [], failed: true });
            }
          }

          if (!screenedSources.length) {
            send({
              type: "status",
              phase: writing ? "writing" : "thinking",
              ...(writing ? STATUS_COPY.writing : STATUS_COPY.thinking),
            });
          }

          if (request.signal.aborted) return;

          // Stage 8: SenseNova SSE streaming (buffer evidence-dependent or mixed/writing turns for safety check).
          const messages: RailChatMessage[] = buildRailMessages(
            {
              mode: member ? "member" : "guest",
              lang,
              workspaceName: null,
              evidence: privateEvidence.length ? privateEvidence : undefined,
              sources: screenedSources.length ? screenedSources : undefined,
              partialWorkspaceEvidence: partialWorkspaceEvidence && !searchQuery,
            },
            checked.history as RailTurn[],
            activeMessage,
          );

          if (searchQuery && !screenedSources.length) {
            send({ type: "verification", status: "abstained" });
            send({
              type: "delta",
              text: webSearchFailed
                ? lang === "th"
                  ? "ค้นเว็บไม่สำเร็จ จึงยังยืนยันข้อมูลไม่ได้ ลองใหม่อีกครั้งค่ะ"
                  : "The web search failed, so I could not verify the answer. Please try again."
                : lang === "th"
                  ? "ยังไม่พบหลักฐานจากเว็บที่ใช้ยืนยันคำตอบได้ ลองระบุชื่อร้าน สถานที่ หรือวันที่ให้ชัดขึ้นค่ะ"
                  : "I could not find usable web evidence to verify an answer. Try narrowing the business, location, or date.",
            });
            send({ type: "done" });
            return;
          }

          if (widgetFactual && !privateEvidence.length && !screenedSources.length) {
            send({ type: "verification", status: "abstained" });
            sendText(
              needsWorkspace
                ? workspaceGapText(workspaceGap, lang)
                : workspaceGapText("insufficient", lang),
            );
            send({ type: "done" });
            return;
          }

          // Buffer the complete reply so safety and language checks see the whole text,
          // even when the provider would otherwise split a leaked word across chunks.
          if (!(await ensureWidgetQuota())) return;

          const modelStartedAt = Date.now();
          let streamedModelText = "";
          const result = await deps.callModelStream(messages, {
            temperature: 0.45,
            reasoningEffort: reasoningEffortForMessage(activeMessage),
            timeoutMs: searchQuery ? 28_000 : 40_000,
            signal: request.signal,
            onDelta: (text) => {
              streamedModelText += text;
            },
          });

          if (!result.ok) {
            if (request.signal.aborted) return;
            send({
              type: "error",
              code: result.code === "rate_limited" ? "rate_limited" : "provider_outage",
              detailTh:
                result.code === "rate_limited"
                  ? "ผู้ให้บริการ AI กำลังจำกัดการเรียก — ลองใหม่ในอีกสักครู่"
                  : "ผู้ให้บริการ AI ไม่พร้อมใช้งานชั่วคราว — ลองใหม่อีกครั้ง",
              detailEn:
                result.code === "rate_limited"
                  ? "The AI provider is rate limiting right now — try again shortly."
                  : "The AI provider is temporarily unavailable — try again shortly.",
            });
            send({ type: "done" });
            return;
          }

          const completedModelText = result.text.trim() ? result.text : streamedModelText;

          quotaCompleted = true;
          await Promise.allSettled([
            deps.recordUsage({
              workspaceId: session.workspaceId ?? undefined,
              accountId: session.accountId ?? undefined,
              operation: "model",
              units:
                result.usage?.totalTokens ??
                (result.usage?.promptTokens ?? 0) + (result.usage?.completionTokens ?? 0),
              latencyMs: Math.max(0, Date.now() - modelStartedAt),
            }),
          ]);

          const replyContext = {
            request: activeMessage,
            history: checked.history as RailTurn[],
            evidence: [
              ...evidenceReplyNames(privateEvidence),
              ...sourceReplyNames(screenedSources),
            ],
          };
          const screened = screenOutgoingReply(completedModelText);
          const replyLanguageOk =
            screened.ok && validateReplyLanguage(screened.text, lang, replyContext).ok;

          if (searchQuery || privateEvidence.length) {
            if (request.signal.aborted) return;
            if (!writing && screened.ok && !replyLanguageOk) {
              send({ type: "verification", status: "abstained" });
              sendText(REPLY_LANGUAGE_FALLBACK[lang]);
              send({ type: "done" });
              return;
            }
            const evidence: RailEvidence[] = [
              ...privateEvidence,
              ...screenedSources.map((source, index) => ({
                id: `W${index + 1}`,
                kind: "web" as const,
                sourceId: source.domain,
                title: source.title,
                content: source.excerpt ?? "",
                publishedAt: source.published,
                checkedAt: source.checkedAt,
              })),
            ];
            const verifyScope: RailRetrievalScope =
              privateEvidence.length && privateScope
                ? privateScope
                : { mode: "guest", workspaceId: null, accountId: null, role: "viewer" };
            const verified =
              screened.ok && screened.text.length <= 12_000
                ? await createRailVerifier(deps.callModel)
                    .verify({
                      answer: screened.text,
                      question: activeMessage,
                      evidence,
                      scope: verifyScope,
                      lang,
                      signal: request.signal,
                      timeoutMs: 8_000,
                    })
                    .catch(() => null)
                : null;
            if (request.signal.aborted) return;
            if (!verified?.ok) {
              send({ type: "verification", status: "abstained" });
              const gap = workspaceGapText("insufficient", lang);
              if (
                !searchQuery &&
                (intent.wantsWeb || currentFacts || offerComparison) &&
                canProposePublicSearch
              ) {
                proposeSearch(publicTerms, gap);
                return;
              }
              sendText(gap);
              send({ type: "done" });
              return;
            }
            send({ type: "verification", status: "verified" });
            const citations =
              !member && session.mode === "guest" && searchQuery
                ? withGuestPublicEvidence(verified.citations, screenedSources)
                : verified.citations;
            send({ type: "citations", citations });
          }

          if (writing) {
            const copyMatch = /<copy>([\s\S]*?)<\/copy>/i.exec(completedModelText);
            const copy = (copyMatch?.[1] ?? completedModelText).trim();
            const wrapper = copyMatch ? completedModelText.replace(copyMatch[0], "").trim() : "";
            let wrapperText: string | null = null;
            let wrapperBlocked: "safety" | "language" | null = null;
            if (wrapper) {
              const checkedWrapper = screenOutgoingReply(wrapper);
              if (!checkedWrapper.ok) {
                wrapperBlocked = "safety";
              } else if (!validateReplyLanguage(checkedWrapper.text, lang, replyContext).ok) {
                wrapperBlocked = "language";
              } else {
                wrapperText = checkedWrapper.text;
              }
            }
            let copyText: string | null = null;
            let copyBlocked: "safety" | "language" | null = null;
            if (copy) {
              const checkedCopy = screenOutgoingReply(copy);
              if (!checkedCopy.ok) {
                copyBlocked = "safety";
              } else if (!validateReplyLanguage(checkedCopy.text, lang, replyContext).ok) {
                copyBlocked = "language";
              } else {
                copyText = checkedCopy.text;
              }
            }
            if (mixedPrefix) send({ type: "delta", text: mixedPrefix.trimEnd() });
            if (wrapperText) send({ type: "delta", text: wrapperText });
            if (copyText) {
              send({
                type: "draft",
                text: copyText,
                titleTh: "ข้อความที่ร่างให้",
                titleEn: "Drafted copy",
              });
            } else if (!wrapperText) {
              send({
                type: "delta",
                text:
                  wrapperBlocked === "safety" || copyBlocked === "safety"
                    ? DRAFT_SAFETY_FALLBACK[lang]
                    : REPLY_LANGUAGE_FALLBACK[lang],
              });
            } else if (copyBlocked === "language") {
              send({ type: "delta", text: DRAFT_LANGUAGE_FALLBACK[lang] });
            } else {
              send({ type: "delta", text: DRAFT_SAFETY_FALLBACK[lang] });
            }
          } else if (!screened.ok) {
            send({ type: "delta", text: UNSAFE_REPLY_FALLBACK[lang] });
          } else if (!replyLanguageOk) {
            send({ type: "delta", text: `${mixedPrefix}${REPLY_LANGUAGE_FALLBACK[lang]}` });
          } else {
            const unbackedClaim =
              !searchQuery &&
              !privateEvidence.length &&
              ACTION_TOOL_INTENT_RE.test(activeMessage) &&
              ACTION_CLAIM_RE.test(screened.text);
            const finalText = unbackedClaim
              ? `${screened.text}\n\n${lang === "th" ? HONESTY_FOOTNOTE_TH : HONESTY_FOOTNOTE_EN}`
              : screened.text;
            send({ type: "delta", text: `${mixedPrefix}${finalText}` });
          }

          if (partialWorkspaceEvidence && !searchQuery && canProposePublicSearch) {
            proposeSearch(publicTerms);
            return;
          }

          // Phase one ends turns with the answer and cited sources (zero automatic follow-up chips).
          const actions: RailAction[] = [];
          if (actions.length) send({ type: "actions", actions });
          send({ type: "done" });
        } catch {
          if (!request.signal.aborted) {
            send({
              type: "error",
              code: "provider_outage",
              detailTh: "เกิดข้อผิดพลาดระหว่างสร้างคำตอบ — ลองอีกครั้ง",
              detailEn: "Something went wrong while composing the answer — try again.",
            });
            send({ type: "done" });
          }
        } finally {
          request.signal.removeEventListener("abort", abort);
          inFlight.release(flightKey);
          if (member && quotaReserved && !quotaCompleted) {
            await deps
              .refundBucketQuota("chat", session.workspaceId ?? undefined)
              .catch(() => null);
          }
          finish();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  };
}
