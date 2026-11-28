import { createHmac } from "node:crypto";

import {
  type RailAction,
  type RailEscalationReason,
  type RailHandoffPayload,
  type RailTurn,
  sanitizeSafeUrl,
} from "@/lib/rail/contracts";

export type EscalationDecision = {
  shouldEscalate: boolean;
  reason?: RailEscalationReason;
  repeatedCount: number;
  frustrationScore: number;
};

const ACCESS_OR_ACCOUNT_RE =
  /\b(locked out|account suspended|lost access|cannot log in|can't sign in|billing dispute|unauthorized charge|revoked access|missing workspace)\b|เข้าบัญชีไม่ได้|ถูกล็อกบัญชี|สิทธิ์หาย|workspace หาย|ถูกระงับบัญชี|เข้าใช้งานไม่ได้เลย/i;

const EXPLICIT_AGENT_RE =
  /\b(human agent|live agent|real person|speak to (a )?(human|person|agent|manager|supervisor|specialist|representative)|talk to (a )?(human|person|agent|manager|specialist)|transfer me|escalate)\b|คุยกับคน|คุยกับเจ้าหน้าที่|ติดต่อเจ้าหน้าที่|คุยกับพนักงาน|คุยกับแอดมิน|ขอคุยกับหัวหน้า|ส่งต่อเจ้าหน้าที่/i;

const STRONG_FRUSTRATION_RE =
  /\b(furious|ridiculous|unacceptable|useless|terrible|horrible|awful|trash|garbage|pathetic|fed up|sick of|waste of time|stupid bot|worst service)\b|ห่วยมาก|แย่มาก|เสียเวลามาก|ไม่รู้เรื่อง|บอทโง่|รับไม่ได้|หงุดหงิด|โมโห|ผิดหวังมาก/gi;

const MILD_FRUSTRATION_RE =
  /\b(frustrated|annoyed|upset|disappointed|still broken|doesn't work|not helping|tired of)\b|รำคาญ|เซ็ง|ไม่ช่วยเลย|ยังแก้ไม่ได้|เสียความรู้สึก/gi;

const LOOP_PHRASE_RE =
  /\b(already told you|i just said|same answer|repeating yourself|asked three times|asked twice|still not fixed|stuck in a loop)\b|บอกไปแล้ว|ถามซ้ำ|ตอบเหมือนเดิม|วนซ้ำ|พูดไปหลายรอบ/i;

function tokenizeForSimilarity(text: string): Set<string> {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = normalized.split(" ").filter((token) => token.length > 1);
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function countRepeatedUserTurns(message: string, history: readonly RailTurn[]): number {
  const currentTokens = tokenizeForSimilarity(message);
  if (currentTokens.size === 0) return 0;
  const userTurns = history.filter((turn) => turn.role === "user").slice(-6);
  let matches = 0;
  for (const turn of userTurns) {
    const prevTokens = tokenizeForSimilarity(turn.content);
    if (
      turn.content.trim().toLowerCase() === message.trim().toLowerCase() ||
      jaccardSimilarity(currentTokens, prevTokens) >= 0.72
    ) {
      matches += 1;
    }
  }
  return matches;
}

/**
 * Evaluates TrendRail user messages for account/access emergencies, explicit human agent
 * requests, high frustration, or repetitive conversational loops.
 */
export function analyzeEscalation(
  message: string,
  history: readonly RailTurn[],
): EscalationDecision {
  const repeatedCount = countRepeatedUserTurns(message, history);
  const strongHits = (message.match(STRONG_FRUSTRATION_RE) ?? []).length;
  const mildHits = (message.match(MILD_FRUSTRATION_RE) ?? []).length;
  const excessivePunctuation = /!{3,}|\?{3,}/.test(message) ? 1 : 0;
  const frustrationScore = strongHits * 2 + mildHits + excessivePunctuation;

  if (ACCESS_OR_ACCOUNT_RE.test(message)) {
    return {
      shouldEscalate: true,
      reason: "account_or_access",
      repeatedCount,
      frustrationScore,
    };
  }
  if (EXPLICIT_AGENT_RE.test(message)) {
    return {
      shouldEscalate: true,
      reason: "explicit_agent_request",
      repeatedCount,
      frustrationScore,
    };
  }
  if (frustrationScore >= 2) {
    return {
      shouldEscalate: true,
      reason: "frustration",
      repeatedCount,
      frustrationScore,
    };
  }
  if (repeatedCount >= 2 || (LOOP_PHRASE_RE.test(message) && history.length >= 2)) {
    return {
      shouldEscalate: true,
      reason: "repetitive_loop",
      repeatedCount,
      frustrationScore,
    };
  }

  return {
    shouldEscalate: false,
    repeatedCount,
    frustrationScore,
  };
}

function cleanLine(raw: string, maxLen = 175): string {
  const stripped = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen - 1)}…` : stripped;
}

function reasonLabel(reason: RailEscalationReason, lang: "th" | "en"): string {
  if (reason === "account_or_access") {
    return lang === "th" ? "ปัญหาสิทธิ์เข้าใช้งานบัญชีหรือพื้นที่ทำงาน" : "Account or workspace access issue";
  }
  if (reason === "frustration") {
    return lang === "th" ? "ผู้ใช้งานแสดงความไม่พอใจสูง" : "High user frustration";
  }
  if (reason === "repetitive_loop") {
    return lang === "th" ? "คำถามวนซ้ำหลายรอบ" : "Repetitive conversational loop";
  }
  return lang === "th" ? "ผู้ใช้งานขอติดต่อเจ้าหน้าที่โดยตรง" : "Direct human specialist request";
}

/** Builds a strict 3-line summary for human support handoff without leaking secrets. */
export function buildThreeLineSummary(input: {
  reason: RailEscalationReason;
  message: string;
  history: readonly RailTurn[];
  workspaceName?: string | null;
  lang: "th" | "en";
}): [string, string, string] {
  const ws = input.workspaceName ? ` [Workspace: ${input.workspaceName}]` : "";
  const line1 = cleanLine(
    input.lang === "th"
      ? `1) ประเด็นล่าสุด: ${input.message}${ws}`
      : `1) User inquiry: ${input.message}${ws}`,
  );

  const userTurns = input.history.filter((turn) => turn.role === "user").length + 1;
  const line2 = cleanLine(
    input.lang === "th"
      ? `2) สาเหตุส่งต่อ: ${reasonLabel(input.reason, "th")} (สนทนาแล้ว ${userTurns} ข้อความ)`
      : `2) Escalation trigger: ${reasonLabel(input.reason, "en")} (${userTurns} user turns in session)`,
  );

  const line3 = cleanLine(
    input.lang === "th"
      ? "3) แนวทางถัดไป: เจ้าหน้าที่ตรวจสอบสิทธิ์/พื้นที่ทำงานและติดต่อกลับภายใน 15 นาทีในเวลาทำการ"
      : "3) Next action: Specialist to review workspace/account status and respond within 15 mins during support hours",
  );

  return [line1, line2, line3];
}

export function signWebhookPayload(secret: string, timestampSec: number, rawBody: string): string {
  const digest = createHmac("sha256", secret).update(`${timestampSec}.${rawBody}`).digest("hex");
  return `sha256=${digest}`;
}

/**
 * Dispatches an HMAC-SHA256 signed handoff payload to the configured support webhook.
 * Never claims a ticket or transfer is confirmed unless HTTP 2xx confirms receipt.
 */
export async function dispatchEscalationWebhook(input: {
  scope: string;
  mode: "guest" | "member";
  reason: RailEscalationReason;
  summaryLines: [string, string, string];
  history: readonly RailTurn[];
  lang: "th" | "en";
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<RailHandoffPayload> {
  const webhookUrl = sanitizeSafeUrl(process.env.RAIL_ESCALATION_WEBHOOK_URL);
  const webhookSecret = process.env.RAIL_ESCALATION_WEBHOOK_SECRET?.trim();
  const supportUrl = sanitizeSafeUrl(process.env.RAIL_SUPPORT_CONTACT_URL, true);
  const supportLabel = process.env.RAIL_SUPPORT_CHANNEL_LABEL?.trim() || undefined;

  const basePayload: Omit<RailHandoffPayload, "deliveryStatus" | "ticketId"> = {
    reason: input.reason,
    summaryLines: input.summaryLines,
    ...(supportLabel ? { supportLabelTh: supportLabel, supportLabelEn: supportLabel } : {}),
    ...(supportUrl ? { supportUrl } : {}),
  };

  if (!webhookUrl || !webhookSecret) {
    return {
      ...basePayload,
      deliveryStatus: "unconfigured",
    };
  }

  const now = input.now ?? new Date();
  const timestampSec = Math.floor(now.getTime() / 1000);
  const rawBody = JSON.stringify({
    event: "rail.escalation.v1",
    createdAt: now.toISOString(),
    scope: input.scope,
    mode: input.mode,
    lang: input.lang,
    reason: input.reason,
    summaryLines: input.summaryLines,
    recentHistory: input.history.slice(-6),
  });
  const signature = signWebhookPayload(webhookSecret, timestampSec, rawBody);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  const onAbort = () => controller.abort();
  input.signal?.addEventListener("abort", onAbort, { once: true });
  if (input.signal?.aborted) controller.abort();

  try {
    const fetchFn = input.fetchImpl ?? fetch;
    const response = await fetchFn(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Rail-Event": "rail.escalation.v1",
        "X-Rail-Timestamp": String(timestampSec),
        "X-Rail-Signature": signature,
      },
      body: rawBody,
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ...basePayload, deliveryStatus: "failed" };
    }

    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const ticketIdRaw = body?.ticketId ?? body?.id ?? body?.reference;
    const ticketId =
      typeof ticketIdRaw === "string" || typeof ticketIdRaw === "number"
        ? String(ticketIdRaw).slice(0, 64)
        : undefined;

    return {
      ...basePayload,
      deliveryStatus: "confirmed",
      ...(ticketId ? { ticketId } : {}),
    };
  } catch {
    return { ...basePayload, deliveryStatus: "failed" };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", onAbort);
  }
}

export function buildEscalationReply(
  handoff: RailHandoffPayload,
  lang: "th" | "en",
): { text: string; actions: RailAction[] } {
  const confirmed = handoff.deliveryStatus === "confirmed";
  const ref = handoff.ticketId ? ` (#${handoff.ticketId})` : "";

  const text =
    lang === "th"
      ? confirmed
        ? `ฉันเข้าใจความกังวลของคุณและส่งต่อเรื่องนี้พร้อมสรุป 3 บรรทัดให้เจ้าหน้าที่ผู้เชี่ยวชาญแล้วค่ะ${ref} 🙏\n• ทีมงานจะตรวจสอบและติดต่อกลับภายใน 15 นาทีในเวลาทำการ (จันทร์–เสาร์ 09:00–19:00 น.)\n• สรุปประเด็นทั้งหมดแนบไว้ด้านล่างเรียบร้อยแล้ว ไม่ต้องอธิบายซ้ำ\nระหว่างรอ คุณต้องการเปิดหน้าตั้งค่าพื้นที่ทำงาน หรือดูเวลาทำการเจ้าหน้าที่ไหมคะ?`
        : `ฉันเข้าใจความกังวลของคุณและสรุปประเด็น 3 บรรทัดพร้อมให้เจ้าหน้าที่รับช่วงต่อทันทีค่ะ 🙏\n• คัดลอกสรุปด้านล่างเพื่อส่งให้ทีมงานตรวจสอบและดูแลให้เสร็จภายใน 15 นาทีในเวลาทำการ\n• ข้อมูลสำคัญถูกรวบรวมไว้ครบแล้ว ไม่ต้องพิมพ์เล่าใหม่\nต้องการคัดลอกสรุปตอนนี้ หรือเปิดหน้าตั้งค่าพื้นที่ทำงานก่อนไหมคะ?`
      : confirmed
        ? `I understand how frustrating this is, and I've handed your case directly to a specialist with a 3-line summary${ref}. 🙏\n• Our team will review your case and respond with a concrete fix within 15 minutes during support hours (Mon–Sat, 09:00–19:00 ICT).\n• Everything you shared is attached below so you won't need to repeat yourself.\nWould you like to open workspace settings or check support hours while they review?`
        : `I understand how frustrating this is, and I've prepared a 3-line handoff summary so a specialist can resolve this right away. 🙏\n• Copy the summary card below for priority review within 15 minutes during support hours (Mon–Sat, 09:00–19:00 ICT).\n• All key details are packed into 3 lines so you won't have to repeat yourself.\nWould you like to copy the summary now or check support hours first?`;

  const actions: RailAction[] = [
    {
      kind: "follow_up",
      labelTh: "ดูเวลาทำการเจ้าหน้าที่",
      labelEn: "Check support hours",
      promptTh: "เวลาทำการเจ้าหน้าที่เปิดกี่โมง",
      promptEn: "What are your support hours?",
    },
    ...(handoff.supportUrl
      ? [
          {
            kind: "link" as const,
            labelTh: handoff.supportLabelTh ?? "เปิดช่องทางติดต่อเจ้าหน้าที่",
            labelEn: handoff.supportLabelEn ?? "Open specialist channel",
            href: handoff.supportUrl,
          },
        ]
      : [
          {
            kind: "link" as const,
            labelTh: "เปิดตั้งค่าพื้นที่ทำงาน",
            labelEn: "Open workspace settings",
            href: "/live/settings",
          },
        ]),
  ];

  return { text, actions };
}
