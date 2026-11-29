import { NextResponse } from "next/server";

import { callServerSenseNovaStream } from "@/lib/ai/adapters/sensenova-server";
import { loginPath } from "@/lib/auth/next";
import { resolveStaticInquiry, StaticInquiryCache, type StaticInquiryHit } from "@/lib/rail/cache";
import {
  detectMessageLanguage,
  isRailPause,
  encodeSseEvent,
  type RailAction,
  type RailChatEvent,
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
import { railKnowledgeEnabled } from "@/lib/rail/knowledge-config";
import { createRailKnowledgeRuntime } from "@/lib/rail/knowledge-runtime";
import type { RailEvidence, RailRetrievalScope } from "@/lib/rail/knowledge-types";
import { productKnowledgeReply } from "@/lib/rail/product-knowledge";
import { railBreadcrumb } from "@/lib/rail/product-map";
import { buildRailMessages, type RailChatMessage, railFollowUps } from "@/lib/rail/prompt";
import {
  clientIpKey,
  InFlightGuard,
  RAIL_RATE_LIMITS,
  SlidingWindowLimiter,
} from "@/lib/rail/rate-limit";
import {
  BUSINESS_PROFILE_HREF,
  buildWorkspaceCards,
  type RailTopic,
  readWorkspaceFacts,
} from "@/lib/rail/readers";
import {
  asksAboutWorkspaceRecords,
  buildPublicSearchQuery,
  classifyRailIntent,
  isGoalOrPredictionQuestion,
  isNavigationIntent,
  navigationFastPathReply,
  reasoningEffortForMessage,
  searchPublicWeb,
} from "@/lib/rail/retrieval";
import { resolveRailSession } from "@/lib/rail/session";
import { recordRailUsage } from "@/lib/rail/usage";
import { extractRailCitations, verifyRailAnswerWithRetry } from "@/lib/rail/verifier";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const guestLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.guest);
const memberLimiter = new SlidingWindowLimiter(RAIL_RATE_LIMITS.member);
const inFlight = new InFlightGuard();
const staticInquiryCache = new StaticInquiryCache<Omit<StaticInquiryHit, "cached">>();
const MAX_BODY_BYTES = 100_000;

const STATUS_COPY = {
  reading_workspace: {
    textTh: "กำลังตรวจสอบข้อมูลธุรกิจ",
    textEn: "Checking your business profile",
  },
  read_only_data: { textTh: "กำลังอ่านหลักฐานแบบไม่แก้ไขข้อมูล", textEn: "Reading read-only evidence" },
  searching_web: { textTh: "กำลังค้นหาเว็บ", textEn: "Searching the web" },
  thinking: { textTh: "กำลังเรียบเรียงคำตอบ", textEn: "Composing the answer" },
  writing: { textTh: "กำลังร่างข้อความ", textEn: "Drafting the copy" },
  escalating: {
    textTh: "กำลังสรุปประเด็น 3 บรรทัด",
    textEn: "Preparing 3-line support summary",
  },
} as const;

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

function linkAction(destId: "business" | "competitors" | "brain" | "items"): RailAction {
  if (destId === "competitors") {
    return {
      kind: "link",
      labelTh: "เปิดคู่แข่งในพื้นที่ทำงาน",
      labelEn: "Open workspace competitors",
      href: "/live/settings?section=brain#workspace-competitors",
    };
  }
  if (destId === "brain") {
    return {
      kind: "link",
      labelTh: "เปิดสมอง AI",
      labelEn: "Open AI Brain",
      href: "/live/settings?section=brain",
    };
  }
  if (destId === "items") {
    return {
      kind: "link",
      labelTh: "เปิดรายการที่เก็บไว้",
      labelEn: "Open collected records",
      href: "/live/items",
    };
  }
  return {
    kind: "link",
    labelTh: "เปิดข้อมูลธุรกิจ",
    labelEn: "Open business profile",
    href: BUSINESS_PROFILE_HREF,
  };
}

function looksLikeWriting(message: string): boolean {
  return /caption|copy|post|draft|slogan|ad text|write|shorter|shorten|translate|แคปชัน|คำโฆษณา|เขียน|ร่าง|โพสต์|สโลแกน|ข้อความ|ย่อ|แปล/i.test(
    message,
  );
}

function defaultTopics(topics: RailTopic[]): RailTopic[] {
  if (topics.length) return [...new Set(topics)];
  return ["items", "profile", "competitors"];
}

function evidenceView(item: RailEvidence) {
  return {
    id: item.id,
    sourceId: item.sourceId,
    kind: item.kind,
    title: item.title,
    url: item.url,
    checkedAt: item.checkedAt,
    excerpt: item.content.slice(0, 280),
  };
}

export async function POST(request: Request) {
  if (appVariant() !== "prod") {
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
  const requestedLang = (payload as { lang?: unknown }).lang === "th" ? "th" : "en";
  const forceWeb = (payload as { web?: unknown }).web === true;
  const lang = detectMessageLanguage(checked.message) ?? requestedLang;

  const session = await resolveRailSession();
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

        if (isRailPause(checked.message)) {
          send({ type: "delta", text: lang === "th" ? "ได้ค่ะ" : "Of course." });
          send({ type: "done" });
          return;
        }

        // Stage 1: Sentiment, account/access issue, explicit agent, or loop escalation guard.
        const escalation = analyzeEscalation(checked.message, checked.history as RailTurn[]);
        if (escalation.shouldEscalate && escalation.reason) {
          send({ type: "status", phase: "escalating", ...STATUS_COPY.escalating });
          const summaryLines = buildThreeLineSummary({
            reason: escalation.reason,
            message: checked.message,
            history: checked.history as RailTurn[],
            workspaceName: session.workspaceName,
            lang,
          });
          const handoff = buildHandoffPayload({
            reason: escalation.reason,
            summaryLines,
          });
          const reply = buildEscalationReply(handoff, lang);
          send({ type: "handoff", handoff });
          send({ type: "delta", text: reply.text });
          if (reply.actions.length) send({ type: "actions", actions: reply.actions });
          send({ type: "done" });
          return;
        }

        const intent = classifyRailIntent(checked.message);
        const navigation = navigationFastPathReply(checked.message);
        const writing = looksLikeWriting(checked.message);
        const recordQuestion = asksAboutWorkspaceRecords(checked.message);

        // Stage 2: Raw-data boundary for goal / prediction inquiries.
        if (isGoalOrPredictionQuestion(checked.message)) {
          send({
            type: "delta",
            text:
              lang === "th"
                ? "ฉันตอบจากข้อมูลดิบที่เก็บไว้เท่านั้น — ไม่มีการตั้งเป้าหมาย วิเคราะห์ผล หรือพยากรณ์แนวโน้ม ดูรายการที่เก็บไว้ได้ที่ /live/items"
                : "I answer only from collected raw data — no goals, outcome analysis, or trend predictions. You can inspect the collected records at /live/items",
          });
          send({
            type: "actions",
            actions: [
              member
                ? {
                    kind: "link",
                    labelTh: "เปิดรายการที่เก็บไว้",
                    labelEn: "Open collected records",
                    href: "/live/items",
                  }
                : {
                    kind: "sign_in",
                    labelTh: "เข้าสู่ระบบเพื่อดูรายการที่เก็บไว้",
                    labelEn: "Sign in to inspect collected records",
                    href: loginPath({ next: "/live/items" }),
                  },
            ],
          });
          send({ type: "done" });
          return;
        }

        // Stage 3: Instant deterministic product navigation fast-path.
        if (
          navigation &&
          isNavigationIntent(checked.message) &&
          intent.kind !== "web" &&
          !writing
        ) {
          if (navigation.dest.id === "monitor") {
            const monitor = productKnowledgeReply("What is Price Monitor?", lang);
            if (monitor) {
              send({ type: "delta", text: monitor.text });
              send({ type: "done" });
              return;
            }
          }
          const href = navigation.dest.section
            ? `/live/settings?section=${navigation.dest.section}${navigation.dest.hash ? `#${navigation.dest.hash}` : ""}`
            : `${navigation.dest.path}${navigation.dest.hash ? `#${navigation.dest.hash}` : ""}`;
          if (!member) {
            send({
              type: "delta",
              text:
                lang === "th"
                  ? `เข้าสู่ระบบเพื่อเปิด${railBreadcrumb(navigation.dest.id, "th").join(" → ")} — หลังเข้าสู่ระบบฉันจะพาไปที่หน้านั้น`
                  : `Sign in to open ${railBreadcrumb(navigation.dest.id, "en").join(" → ")}. After sign-in I will take you there.`,
            });
            send({
              type: "actions",
              actions: [
                {
                  kind: "sign_in",
                  labelTh: "เข้าสู่ระบบ",
                  labelEn: "Sign in",
                  href: loginPath({ next: href }),
                },
              ],
            });
            send({ type: "done" });
            return;
          }
          send({
            type: "delta",
            text: lang === "th" ? navigation.textTh : navigation.textEn,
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

        // Stage 4: Static inquiry cache & product-knowledge fast-path (zero LLM latency).
        if (!writing && !recordQuestion && !forceWeb) {
          const staticHit = resolveStaticInquiry(checked.message, lang, staticInquiryCache);
          if (staticHit) {
            send({ type: "cache_hit", key: staticHit.cacheKey, category: staticHit.category });
            send({ type: "delta", text: staticHit.text });
            if (staticHit.actions.length) send({ type: "actions", actions: staticHit.actions });
            send({ type: "done" });
            return;
          }
        }

        const product = productKnowledgeReply(checked.message, lang);
        if (product && !writing && !recordQuestion) {
          const cacheKey = `product:${lang}:${product.href}`;
          send({ type: "cache_hit", key: cacheKey, category: "product_knowledge" });
          send({ type: "delta", text: product.text });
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

        // Stage 5: Fail-closed guest boundary for private workspace questions.
        if (!member && (asksAboutWorkspaceRecords(checked.message) || intent.topics.length > 0)) {
          const href = loginPath({ next: "/live/items" });
          send({
            type: "delta",
            text:
              lang === "th"
                ? "เข้าสู่ระบบเพื่อดูรายการที่เก็บไว้ในพื้นที่ทำงาน — หลังเข้าสู่ระบบ ฉันจะเปิดรายการที่เก็บไว้ให้ที่ /live/items"
                : "Sign in to see collected records from your workspace. After sign-in I will open the collected records at /live/items.",
          });
          send({
            type: "actions",
            actions: [
              {
                kind: "sign_in",
                labelTh: "เข้าสู่ระบบ",
                labelEn: "Sign in",
                href,
              },
            ],
          });
          send({ type: "done" });
          return;
        }

        // Stage 6: Parallel retrieval (workspace reads + public web search).
        const wantsWorkspace = member && (recordQuestion || intent.topics.length > 0);
        const topics = wantsWorkspace ? defaultTopics(intent.topics) : [];
        const recordTopicsOnly = intent.topics.some((topic) =>
          ["items", "plan", "jobs", "usage", "analysis", "profile"].includes(topic),
        );
        const searchQuery =
          (intent.wantsWeb || forceWeb) && !writing && !recordQuestion && !recordTopicsOnly
            ? buildPublicSearchQuery(checked.message)
            : null;
        if (request.signal.aborted) return;

        const knowledgeOn =
          railKnowledgeEnabled({ accountId: session.accountId, role: session.role }) && member;
        const knowledgeScope: RailRetrievalScope | null = knowledgeOn
          ? {
              mode: "member",
              workspaceId: session.workspaceId,
              accountId: session.accountId,
              role: session.role ?? "viewer",
            }
          : null;
        const knowledgeRuntime = createRailKnowledgeRuntime();
        const knowledgePromise =
          knowledgeOn && knowledgeScope
            ? knowledgeRuntime.prepare({
                message: checked.message,
                scope: knowledgeScope,
                lang,
                topics,
                signal: request.signal,
              })
            : null;
        if (knowledgePromise) {
          send({ type: "status", phase: "read_only_data", ...STATUS_COPY.read_only_data });
        }

        const factsPromise = wantsWorkspace ? readWorkspaceFacts(topics) : null;
        const searchPromise = searchQuery
          ? searchPublicWeb(searchQuery, { timeoutMs: 15_000, signal: request.signal })
          : null;

        if (factsPromise) {
          send({ type: "status", phase: "reading_workspace", ...STATUS_COPY.reading_workspace });
        }

        const facts = factsPromise ? await factsPromise.catch(() => null) : null;
        const knowledge = knowledgePromise ? await knowledgePromise.catch(() => null) : null;
        const allEvidence = knowledge
          ? [
              ...new Map(
                [...knowledge.evidence, ...knowledge.memoryEvidence].map((item) => [item.id, item]),
              ).values(),
            ]
          : [];

        if (facts || knowledge) {
          // Membership and scope can change mid-request; fail closed before private output.
          const fresh = await resolveRailSession();
          if (fresh.mode !== "member" || fresh.workspaceId !== session.workspaceId) {
            send({
              type: "error",
              code: "session_expired",
              detailTh: "สิทธิ์ในพื้นที่ทำงานเปลี่ยนไประหว่างอ่านข้อมูล — เริ่มบทสนทนาใหม่แล้วลองอีกครั้ง",
              detailEn:
                "Your workspace access changed while reading — start a new chat and try again.",
            });
            send({ type: "done" });
            return;
          }
        }

        if (facts) {
          for (const card of buildWorkspaceCards(facts)) {
            send({ type: "workspace_card", card });
          }
        }

        if (knowledgeOn && knowledgeScope && knowledge) {
          const remembered = await knowledgeRuntime
            .remember({
              message: checked.message,
              scope: knowledgeScope,
            })
            .catch(() => ({ ok: false as const }));
          if (remembered.ok) send({ type: "memory_saved", kind: remembered.kind });
          for (const event of knowledge.toolEvents) {
            send({ type: "tool_result", ...event });
          }
          if (allEvidence.length) {
            send({ type: "knowledge", evidence: allEvidence.map(evidenceView) });
          }
        }

        if (searchPromise) {
          send({ type: "status", phase: "searching_web", ...STATUS_COPY.searching_web });
        }
        const searchStartedAt = Date.now();
        const search = searchPromise ? await searchPromise : null;
        if (searchPromise) {
          await Promise.allSettled([
            recordRailUsage({
              workspaceId: session.workspaceId ?? undefined,
              accountId: session.accountId ?? undefined,
              operation: "web",
              units: search?.status === "ok" ? search.sources.length : 0,
              latencyMs: Math.max(0, Date.now() - searchStartedAt),
            }),
          ]);
        }
        if (search?.status === "ok") {
          send({ type: "web_sources", sources: search.sources });
        } else if (search) {
          send({ type: "web_sources", sources: [], failed: true });
        }

        const hasEvidence = Boolean(facts || search?.status === "ok" || allEvidence.length);
        if (!hasEvidence) {
          send({
            type: "status",
            phase: writing ? "writing" : "thinking",
            ...(writing ? STATUS_COPY.writing : STATUS_COPY.thinking),
          });
        }

        if (request.signal.aborted) return;
        if (member) {
          const stillMember = await resolveRailSession();
          if (stillMember.mode !== "member" || stillMember.workspaceId !== session.workspaceId) {
            send({
              type: "error",
              code: "session_expired",
              detailTh: "สิทธิ์ในพื้นที่ทำงานเปลี่ยนไประหว่างสร้างคำตอบ — เริ่มบทสนทนาใหม่แล้วลองอีกครั้ง",
              detailEn:
                "Your workspace access changed while composing — start a new chat and try again.",
            });
            send({ type: "done" });
            return;
          }
        }

        // Stage 7: Instant-start SenseNova SSE token streaming with embedded Raily prompt.
        const messages: RailChatMessage[] = buildRailMessages(
          {
            mode: member ? "member" : "guest",
            lang,
            workspaceName: session.workspaceName,
            facts: facts ?? undefined,
            sources: search?.status === "ok" ? search.sources : undefined,
            evidence: allEvidence.length ? allEvidence : undefined,
          },
          checked.history as RailTurn[],
          checked.message,
        );

        const verifyKnowledge =
          knowledgeOn &&
          !writing &&
          knowledge?.risk === "high" &&
          allEvidence.length > 0 &&
          knowledgeScope !== null;
        const modelStartedAt = Date.now();
        const result = await callServerSenseNovaStream(messages, {
          temperature: 0.45,
          reasoningEffort: reasoningEffortForMessage(checked.message),
          timeoutMs: 40_000,
          signal: request.signal,
          onDelta: writing || verifyKnowledge ? undefined : (text) => send({ type: "delta", text }),
        });

        if (!result.ok) {
          if (request.signal.aborted) return;
          send({
            type: "error",
            code: result.code === "rate_limited" ? "rate_limited" : "provider_outage",
            detailTh:
              result.code === "rate_limited"
                ? "ผู้ให้บริการ AI กำลังจำกัดการเรียก — ลองใหม่ในอีกสักครู่"
                : "ผู้ให้บริการ AI ไม่พร้อมใช้งานชั่วคราว — ข้อมูลที่อ่านได้แล้วยังอยู่ด้านบน",
            detailEn:
              result.code === "rate_limited"
                ? "The AI provider is rate limiting right now — try again shortly."
                : "The AI provider is temporarily unavailable — facts already shown above are kept.",
          });
          send({ type: "done" });
          return;
        }

        await Promise.allSettled([
          recordRailUsage({
            workspaceId: session.workspaceId ?? undefined,
            accountId: session.accountId ?? undefined,
            operation: "model",
            units:
              result.usage?.totalTokens ??
              (result.usage?.promptTokens ?? 0) + (result.usage?.completionTokens ?? 0),
            latencyMs: Math.max(0, Date.now() - modelStartedAt),
          }),
        ]);

        if (verifyKnowledge && knowledgeScope) {
          if (request.signal.aborted) return;
          const verifierStartedAt = Date.now();
          const verified = await verifyRailAnswerWithRetry({
            answer: result.text,
            evidence: allEvidence,
            scope: knowledgeScope,
            lang,
            signal: request.signal,
          }).catch(() => null);
          await Promise.allSettled([
            recordRailUsage({
              workspaceId: session.workspaceId ?? undefined,
              accountId: session.accountId ?? undefined,
              operation: "verifier",
              units: 1,
              latencyMs: Math.max(0, Date.now() - verifierStartedAt),
            }),
          ]);
          if (verified?.ok) {
            send({ type: "citations", citations: verified.citations });
            send({ type: "verification", status: "verified" });
            send({ type: "delta", text: result.text });
          } else {
            send({ type: "verification", status: "abstained" });
            send({
              type: "delta",
              text:
                lang === "th"
                  ? "ฉันยังยืนยันคำตอบนี้จากหลักฐานที่อ่านได้ไม่ครบ จึงไม่จะเดาค่าที่สำคัญ — ลองเพิ่มรายการหรือแหล่งข้อมูลที่ต้องการเปรียบเทียบ"
                  : "I could not verify this answer completely from the available evidence, so I will not guess. Add the records or sources you want compared and try again.",
            });
          }
        } else if (!writing && allEvidence.length) {
          const citations = extractRailCitations(result.text, allEvidence);
          if (citations.length) send({ type: "citations", citations });
        }

        const copyMatch = writing ? /<copy>([\s\S]*?)<\/copy>/i.exec(result.text) : null;
        if (writing) {
          const copy = (copyMatch?.[1] ?? result.text).trim();
          const wrapper = copyMatch ? result.text.replace(copyMatch[0], "").trim() : "";
          if (wrapper) send({ type: "delta", text: wrapper });
          if (copy) {
            send({
              type: "draft",
              text: copy,
              titleTh: "ข้อความที่ร่างให้",
              titleEn: "Drafted copy",
            });
          }
        }

        const actions: RailAction[] = [];
        const followUps = railFollowUps({
          lang,
          intentKind: intent.kind,
          topics,
          writing,
          member,
        }).slice(0, 2);
        for (const followUp of followUps) {
          actions.push({
            kind: "follow_up",
            labelTh: followUp.labelTh,
            labelEn: followUp.labelEn,
            promptTh: followUp.promptTh,
            promptEn: followUp.promptEn,
          });
        }
        if (member) {
          if (topics.includes("competitors")) actions.push(linkAction("competitors"));
          else if (topics.includes("usage")) actions.push(linkAction("brain"));
          else if (topics.includes("profile")) actions.push(linkAction("business"));
          else if (topics.includes("items")) actions.push(linkAction("items"));
        }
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
}
