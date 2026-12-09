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

/**
 * Standalone salutations only. Both patterns are anchored to the whole
 * normalized message, so a greeting attached to a request, command, approval,
 * or pending-question continuation does not match. This is the single shared
 * matcher/reply used by both chat handlers: a pure greeting is answered
 * locally, in the greeting's own language, with no generation, workspace
 * tools, or quota spend.
 */
const ENGLISH_GREETING_RE =
  /^(?:hi+|hey+|hello+|hiya|howdy|yo|good morning|good afternoon|good evening|good day|greetings)(?:\s+there)?(?:\s+raily)?$/i;
const THAI_GREETING_RE =
  /^(?:สวัสดี(?:ตอนเช้า|ตอนบ่าย|ตอนเย็น|ตอนค่ำ)?|หวัดดี|ทักทาย|ไฮ+|เฮลโหล+|ฮัลโหล+|เฮ้)(?:\s*(?:นะคะ|นะครับ|ค่ะ|คะ|ครับ|คร้าบ|คับ|จ๊ะ|จ้า|ค่า))?$/u;
const THAI_TRANSLITERATED_GREETING_RE =
  /^(?:sawadee|sawasdee|sawatdee|swasdee)(?:\s+(?:krap|ka|krub|kub|ja))?$/i;

export function pureGreetingReply(message: string): string | null {
  const normalized = message
    .normalize("NFC")
    .trim()
    .replace(/า{2,}/gu, "า")
    .replace(/\s+/g, " ")
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "")
    .toLowerCase();
  if (THAI_GREETING_RE.test(normalized) || THAI_TRANSLITERATED_GREETING_RE.test(normalized)) {
    return "สวัสดีค่ะ วันนี้อยากคุยเรื่องอะไรดีคะ?";
  }
  if (ENGLISH_GREETING_RE.test(normalized)) {
    if (normalized.startsWith("good morning"))
      return "Good morning! What would you like to talk about?";
    if (normalized.startsWith("good afternoon"))
      return "Good afternoon! What would you like to talk about?";
    if (normalized.startsWith("good evening"))
      return "Good evening! What would you like to talk about?";
    return "Hi there! What would you like to talk about?";
  }
  return null;
}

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
  // Recognized pure salutations repeated across turns are not a loop; every
  // other repeated message (and loop phrasing) keeps escalating above.
  if (
    !pureGreetingReply(message) &&
    (repeatedCount >= 2 || (LOOP_PHRASE_RE.test(message) && history.length >= 2))
  ) {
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
  lang: "th" | "en";
}): [string, string, string] {
  const line1 = cleanLine(
    input.lang === "th" ? `1) ประเด็นล่าสุด: ${input.message}` : `1) User inquiry: ${input.message}`,
  );

  const userTurns = input.history.filter((turn) => turn.role === "user").length + 1;
  const line2 = cleanLine(
    input.lang === "th"
      ? `2) สาเหตุส่งต่อ: ${reasonLabel(input.reason, "th")} (สนทนาแล้ว ${userTurns} ข้อความ)`
      : `2) Escalation trigger: ${reasonLabel(input.reason, "en")} (${userTurns} user turns in session)`,
  );

  const line3 = cleanLine(
    input.lang === "th"
      ? "3) แนวทางถัดไป: คัดลอกสรุปนี้ส่งให้ทีมงานทางช่องทางติดต่อเพื่อช่วยตรวจสอบสิทธิ์และพื้นที่ทำงาน"
      : "3) Next action: Copy and share this summary with support to review your workspace/account access",
  );

  return [line1, line2, line3];
}

/**
 * Builds the 3-line support handoff payload with an optional configured contact channel.
 */
export function buildHandoffPayload(input: {
  reason: RailEscalationReason;
  summaryLines: [string, string, string];
}): RailHandoffPayload {
  const supportUrl = sanitizeSafeUrl(process.env.RAIL_SUPPORT_CONTACT_URL, true);
  const supportLabel = process.env.RAIL_SUPPORT_CHANNEL_LABEL?.trim() || undefined;

  return {
    reason: input.reason,
    summaryLines: input.summaryLines,
    ...(supportLabel ? { supportLabelTh: supportLabel, supportLabelEn: supportLabel } : {}),
    ...(supportUrl ? { supportUrl } : {}),
  };
}

export function buildEscalationReply(
  handoff: RailHandoffPayload,
  lang: "th" | "en",
): { text: string; actions: RailAction[] } {
  const text =
    lang === "th"
      ? "คัดลอกสรุปด้านล่างเพื่อส่งให้ทีมงานตรวจสอบได้ค่ะ"
      : "Copy the summary below to share it with support.";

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
