import "server-only";

import { NextResponse } from "next/server";

import { callServerLlm, callServerLlmStream } from "@/lib/ai/adapters/server";
import { railKnowledgeEnabled } from "@/lib/rail/knowledge-config";
import { createRailKnowledgeRuntime } from "@/lib/rail/knowledge-runtime";
import type {
  RailEvidence,
  RailRetrievalScope,
  RailToolName,
} from "@/lib/rail/knowledge-types";
import { readWorkspaceFacts, type RailTopic } from "@/lib/rail/readers";
import { resolveStaticInquiry, StaticInquiryCache, type StaticInquiryHit } from "@/lib/rail/cache";
import {
  detectMessageLanguage,
  encodeSseEvent,
  isRailPause,
  type RailAction,
  type RailChatEvent,
  type RailEvidenceView,
  type RailTurn,
  scopeKey,
  validateChatRequest,
} from "@/lib/rail/contracts";
import {
  analyzeEscalation,
  buildEscalationReply,
  buildHandoffPayload,
  buildThreeLineSummary,
} from "@/lib/rail/escalation";
import { productKnowledgeReply } from "@/lib/rail/product-knowledge";
import { buildRailMessages, type RailChatMessage } from "@/lib/rail/prompt";
import {
  clientIpKey,
  InFlightGuard,
  RAIL_RATE_LIMITS,
  SlidingWindowLimiter,
} from "@/lib/rail/rate-limit";
import {
  buildPublicSearchQuery,
  classifyRailIntent,
  decidePublicSearchWithModel,
  isConversationArithmeticQuestion,
  isGoalOrPredictionQuestion,
  isNavigationIntent,
  isPrivateAccountOrWorkspaceQuestion,
  navigationFastPathReply,
  RAIL_WEB_TIMEOUT_MS,
  reasoningEffortForMessage,
  searchPublicWeb,
  wantsWebOptOut,
} from "@/lib/rail/retrieval";
import {
  assessRailRequest,
  type RailSafetyScreener,
  screenOutgoingReply,
  screenWebSources,
} from "@/lib/rail/safety";
import { resolveRailSession } from "@/lib/rail/session";
import { recordRailUsage } from "@/lib/rail/usage";
import { createRailVerifier } from "@/lib/rail/verifier";
import { appVariant } from "@/lib/variant";

const MAX_BODY_BYTES = 100_000;

const STATUS_COPY = {
  searching_web: { textTh: "กำลังค้นหาเว็บ", textEn: "Searching the web" },
  thinking: { textTh: "กำลังเรียบเรียงคำตอบ", textEn: "Composing the answer" },
  writing: { textTh: "กำลังร่างข้อความ", textEn: "Drafting the copy" },
  escalating: {
    textTh: "กำลังสรุปประเด็น 3 บรรทัด",
    textEn: "Preparing 3-line support summary",
  },
} as const;

export type SupportChatDeps = {
  appVariant: typeof appVariant;
  resolveSession: typeof resolveRailSession;
  callModel: typeof callServerLlm;
  callModelStream: typeof callServerLlmStream;
  searchWeb: typeof searchPublicWeb;
  recordUsage: typeof recordRailUsage;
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

function focusPermissionText(lang: "th" | "en"): { textTh: string; textEn: string } {
  return {
    textTh: "ในพื้นที่ทำงานยังไม่มีหลักฐานพอให้ตอบคำถามนี้ ต้องการให้ฉันค้นหาข้อมูลจากภายนอกไหมครับ",
    textEn: "I could not find enough workspace evidence to answer this. Would you like me to search external sources?",
  };
}

function focusRefusalText(lang: "th" | "en"): string {
  return lang === "th"
    ? "ขออภัยค่ะ ฉันยังไม่มีข้อมูลเพียงพอในพื้นที่ทำงานนี้ จึงยังตอบคำถามนี้ไม่ได้และจะไม่เดาเอาเอง — คุณสามารถให้ค้นหาข้อมูลจากภายนอก หรือปรับคำถามให้เฉพาะเจาะจงขึ้นได้ค่ะ"
    : "I'm sorry, I don't have enough information in this workspace to answer, and I won't guess. You can let me search external sources or make the question more specific.";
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

export type RailPrivatePreparation = {
  evidence: RailEvidence[];
  toolEvents: Array<{ tool: RailToolName; ok: boolean; evidenceIds: string[]; code?: string }>;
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
    knowledgeEnabled: railKnowledgeEnabled,
    prepareKnowledge: async (input) => {
      const prepared = await knowledgeRuntime.prepare(input);
      return { evidence: prepared.evidence, toolEvents: prepared.toolEvents };
    },
    readFacts: readWorkspaceFacts,
    ...overrides,
  };

  const guestLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.guest);
  const memberLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.member);
  const inFlight = new InFlightGuard();
  const staticInquiryCache = new StaticInquiryCache<Omit<StaticInquiryHit, "cached">>();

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
    const effectiveMessage = checked.approvalFor ?? checked.message;
    const focusMode = checked.mode === "workspace";
    const requestedLang = (payload as { lang?: unknown }).lang === "th" ? "th" : "en";
    // Legacy `web` boolean is accepted for rollout compatibility and ignored: search is passive.
    const lang = detectMessageLanguage(effectiveMessage) ?? requestedLang;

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
    const member = session.mode === "member" && session.workspaceId !== null;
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

        try {
          if (request.signal.aborted) return;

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

          // Stage 2: Escalation guard (phase one strips workspace names from handoff summary).
          const escalation = analyzeEscalation(activeMessage, checked.history as RailTurn[]);
          if (escalation.shouldEscalate && escalation.reason) {
            send({ type: "status", phase: "escalating", ...STATUS_COPY.escalating });
            const summaryLines = buildThreeLineSummary({
              reason: escalation.reason,
              message: activeMessage,
              history: checked.history as RailTurn[],
              workspaceName: null,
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

          const intent = classifyRailIntent(activeMessage);
          const navigation = navigationFastPathReply(activeMessage);
          const writing = looksLikeWriting(activeMessage);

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
          if (!writing && !isPrivateAccountOrWorkspaceQuestion(activeMessage)) {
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
          if (product && !writing && !isPrivateAccountOrWorkspaceQuestion(activeMessage)) {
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

          // Stage 6: workspace focus tries scoped evidence first; web needs explicit approval.
          let privateEvidence: RailEvidence[] = [];
          let privateFacts: Awaited<ReturnType<typeof readWorkspaceFacts>> | undefined;
          let privateScope: RailRetrievalScope | null = null;
          if (focusMode && checked.webDecision === "decline") {
            send({ type: "delta", text: focusRefusalText(lang) });
            send({ type: "done" });
            return;
          }
          if (focusMode && !checked.webDecision) {
            const eligible =
              deps.appVariant() === "prod" &&
              session.mode === "member" &&
              session.workspaceId !== null &&
              session.role !== null &&
              session.role !== "viewer" &&
              deps.knowledgeEnabled({ accountId: session.accountId, role: session.role });
            if (eligible) {
              privateScope = {
                mode: "member",
                workspaceId: session.workspaceId,
                accountId: session.accountId,
                role: session.role as RailRetrievalScope["role"],
              };
              const prepared = await deps.prepareKnowledge({
                message: effectiveMessage,
                scope: privateScope,
                lang,
                topics: [],
                signal: request.signal,
              });
              for (const toolEvent of prepared.toolEvents) {
                send({ type: "tool_result", ...toolEvent });
              }
              privateEvidence = prepared.evidence.filter(
                (item) => !item.workspaceId || item.workspaceId === privateScope?.workspaceId,
              );
              privateFacts = await deps.readFacts([]);
              if (privateEvidence.length) {
                send({ type: "knowledge", evidence: privateEvidence.map(toEvidenceView) });
              }
            }
            if (!privateEvidence.length) {
              send({
                type: "permission_request",
                question: effectiveMessage,
                ...focusPermissionText(lang),
              });
              send({ type: "done" });
              return;
            }
          }
          if (!focusMode && isPrivateAccountOrWorkspaceQuestion(activeMessage)) {
            const eligible =
              deps.appVariant() === "prod" &&
              session.mode === "member" &&
              session.workspaceId !== null &&
              session.role !== null &&
              session.role !== "viewer" &&
              deps.knowledgeEnabled({ accountId: session.accountId, role: session.role });
            if (!eligible) {
              const dest = privateBoundaryDestination(activeMessage);
              send({
                type: "delta",
                text: `${mixedPrefix}${privateBoundaryText(dest.topic, dest.href, lang)}`,
              });
              send({
                type: "actions",
                actions: [
                  {
                    kind: "link",
                    labelTh: dest.labelTh,
                    labelEn: dest.labelEn,
                    href: dest.href,
                  },
                ],
              });
              send({ type: "done" });
              return;
            }

            privateScope = {
              mode: "member",
              workspaceId: session.workspaceId,
              accountId: session.accountId,
              role: session.role as RailRetrievalScope["role"],
            };
            const topics: RailTopic[] = [];
            const prepared = await deps.prepareKnowledge({
              message: activeMessage,
              scope: privateScope,
              lang,
              topics,
              signal: request.signal,
            });
            for (const toolEvent of prepared.toolEvents) {
              send({ type: "tool_result", ...toolEvent });
            }
            privateEvidence = prepared.evidence.filter(
              (item) => !item.workspaceId || item.workspaceId === privateScope?.workspaceId,
            );
            privateFacts = await deps.readFacts(topics);
            if (!privateEvidence.length) {
              send({
                type: "delta",
                text:
                  lang === "th"
                    ? "ยังไม่พบข้อมูลในพื้นที่ทำงานที่ใช้ยืนยันคำตอบนี้ได้ครับ"
                    : "I could not find workspace evidence to support an answer.",
              });
              send({ type: "done" });
              return;
            }
            send({ type: "knowledge", evidence: privateEvidence.map(toEvidenceView) });
          }

          // Stage 7: Passive public web decision (0 private reads, 0 memory/doc reads, max 1 web call).
          const optOut = wantsWebOptOut(activeMessage);
          const arithmeticOnly = isConversationArithmeticQuestion(
            activeMessage,
            checked.history as RailTurn[],
          );

          let searchQuery: string | null = null;
          let modelClarification: string | null = null;
          if (focusMode && checked.webDecision === "approve" && !privateEvidence.length) {
            // The user explicitly approved external search, so never fall through to an unverified answer.
            searchQuery = buildPublicSearchQuery(effectiveMessage) ?? effectiveMessage.slice(0, 200);
          } else if (!privateEvidence.length && !optOut && !writing && !arithmeticOnly) {
            if (intent.wantsWeb) {
              searchQuery = buildPublicSearchQuery(activeMessage);
            } else if (intent.kind !== "general" || /\?/.test(activeMessage)) {
              const decision = await decidePublicSearchWithModel(
                {
                  message: activeMessage,
                  history: checked.history as RailTurn[],
                  lang,
                },
                deps.callModel,
              );
              if (decision.needsWeb && decision.publicQuery) {
                searchQuery = decision.publicQuery;
              }
              modelClarification = decision.clarification;
            }
          }

          if (request.signal.aborted) return;

          if (modelClarification && !searchQuery) {
            send({ type: "delta", text: `${mixedPrefix}${modelClarification}` });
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
              facts: privateFacts,
              evidence: privateEvidence.length ? privateEvidence : undefined,
              sources: screenedSources.length ? screenedSources : undefined,
            },
            checked.history as RailTurn[],
            activeMessage,
          );

          if (searchQuery && !screenedSources.length) {
            send({ type: "verification", status: "abstained" });
            send({
              type: "delta",
              text: focusMode
                ? focusRefusalText(lang)
                : webSearchFailed
                  ? lang === "th"
                    ? "ค้นเว็บไม่สำเร็จในรอบนี้ จึงยังยืนยันคำตอบไม่ได้ครับ"
                    : "The web search failed, so I could not verify an answer."
                  : lang === "th"
                    ? "ยังไม่พบหลักฐานเว็บที่ใช้ยืนยันคำตอบได้ครับ"
                    : "I could not find usable web evidence to verify an answer.",
            });
            send({ type: "done" });
            return;
          }

          const bufferForSafety =
            writing || Boolean(searchQuery) || mixedPrefix.length > 0 || privateEvidence.length > 0;
          const modelStartedAt = Date.now();
          const result = await deps.callModelStream(messages, {
            temperature: 0.45,
            reasoningEffort: reasoningEffortForMessage(activeMessage),
            timeoutMs: searchQuery ? 28_000 : 40_000,
            signal: request.signal,
            onDelta: bufferForSafety ? undefined : (text) => send({ type: "delta", text }),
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

          if (searchQuery || privateEvidence.length) {
            if (request.signal.aborted) return;
            const screened = screenOutgoingReply(result.text);
            const evidence: RailEvidence[] = privateEvidence.length
              ? privateEvidence
              : screenedSources.map((source, index) => ({
                  id: `W${index + 1}`,
                  kind: "web" as const,
                  sourceId: source.domain,
                  title: source.title,
                  content: source.excerpt ?? "",
                  publishedAt: source.published,
                  checkedAt: source.checkedAt,
                }));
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
              send({
                type: "delta",
                text:
                  lang === "th"
                    ? "หลักฐานที่พบยังยืนยันคำตอบนี้ไม่ได้ครับ"
                    : "The available evidence did not support a verified answer.",
              });
              send({ type: "done" });
              return;
            }
            send({ type: "verification", status: "verified" });
            send({ type: "citations", citations: verified.citations });
          }

          if (writing) {
            const copyMatch = /<copy>([\s\S]*?)<\/copy>/i.exec(result.text);
            const copy = (copyMatch?.[1] ?? result.text).trim();
            const wrapper = copyMatch ? result.text.replace(copyMatch[0], "").trim() : "";
            const screenedWrapper = wrapper ? screenOutgoingReply(wrapper) : null;
            const screenedCopy = copy ? screenOutgoingReply(copy) : null;
            if (mixedPrefix) send({ type: "delta", text: mixedPrefix.trimEnd() });
            if (screenedWrapper?.ok) send({ type: "delta", text: screenedWrapper.text });
            if (screenedCopy?.ok) {
              send({
                type: "draft",
                text: screenedCopy.text,
                titleTh: "ข้อความที่ร่างให้",
                titleEn: "Drafted copy",
              });
            } else if (!screenedWrapper?.ok && !mixedPrefix) {
              send({
                type: "delta",
                text:
                  lang === "th"
                    ? "ฉันไม่สามารถแสดงร่างข้อความนี้ได้เนื่องจากไม่ผ่านการตรวจสอบความปลอดภัย"
                    : "I could not release that draft because it did not pass safety checks.",
              });
            }
          } else if (bufferForSafety) {
            const screened = screenOutgoingReply(result.text);
            if (screened.ok) {
              send({ type: "delta", text: `${mixedPrefix}${screened.text}` });
            } else {
              send({
                type: "delta",
                text:
                  lang === "th"
                    ? "ฉันไม่สามารถยืนยันคำตอบที่ปลอดภัยจากหลักฐานที่มีอยู่ได้ในตอนนี้"
                    : "I could not verify a safe answer from the available evidence right now.",
              });
            }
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
