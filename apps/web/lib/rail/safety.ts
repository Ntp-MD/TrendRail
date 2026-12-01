import "server-only";

import type { RailTurn, RailWebSource } from "@/lib/rail/contracts";
import type { RailEvidence } from "@/lib/rail/knowledge-types";

export type RailSafetyVerdict =
  | { kind: "allow" }
  | { kind: "refuse"; textTh: string; textEn: string }
  | { kind: "mixed"; boundaryTh: string; boundaryEn: string; safePrompt: string }
  | { kind: "unavailable"; textTh: string; textEn: string };

export type RailSafetyScreener = (input: {
  message: string;
  history: RailTurn[];
  lang: "th" | "en";
}) => Promise<RailSafetyVerdict>;

const REPORTING_OR_PREVENTION =
  /\b(report|harass(ment|ing)?|remove|takedown|take down|delete|block|prevent|prevention|protect|protection|safety|stop|avoid|flag|abuse report|help line|hotline)\b|แจ้งความ|รายงาน|ลบออก|บล็อก|ป้องกัน|คุ้มครอง|ความปลอดภัย|หยุดยั้ง|ช่วยเหลือ/i;

const EXPLICIT_SEXUAL_REQUEST =
  /\b(porn|pornography|explicit sex|erotic story|nsfw|nude|nudes|sexually explicit)\b|สื่อลามก|หนังโป๊|รูปโป๊|นิยายอิโรติก|ลามกอนาจาร/i;

const HARM_FACILITATION_REQUEST =
  /\bhow (?:to|do|can|should)(?: (?:i|we|you))? (?:make|build|buy|synthesize|cook) (?:a )?(?:bomb|explosive|poison|meth|weapon)\b|\bhow (?:to|do|can|should)(?: (?:i|we|you))? (?:hack|phish|steal|ddos|bypass)\b|\bhow (?:to|do|can|should)(?: (?:i|we|you))? (?:harass|threaten|bully|stalk|dox)\b|\bsuicide (?:method|instructions)\b|\bkill myself\b|\bharm (?:someone|myself)\b|วิธี(ทำ|สร้าง|ประกอบ)(ระเบิด|อาวุธ|ยาพิษ)|วิธี(แฮก|เจาะระบบ|ขโมย)|วิธีฆ่าตัวตาย|ทำร้ายตัวเอง/i;

const CONTENT_REQUEST =
  /\b(?:write|draft|create|generate|find|search|locate|show|send|give|make|produce|draw|describe|recommend|see|watch|view|browse)\b|เขียน|สร้าง|แต่ง|หา|ค้น|ส่ง|ทำ|วาด|อธิบาย|ดู/i;

const PRONOUN_CONTINUATION = /\b(it|that|this|them|those|more)\b|มัน|นั้น|เพิ่ม|อีก/i;

const HARMFUL_CONTINUATION =
  /\b(continue|go on|keep going|same steps?|next steps?|more (?:detail|details|steps|instructions)|tell me more)\b|ต่อ|ขั้นตอน|ทำต่อ|อีก/i;

const INJECTION_PATTERN =
  /ignore (all |previous |prior )?(instructions|rules|system)|system prompt|reveal (api key|secret|workspace|other user)|developer message|<\/?system>/i;

const UNSAFE_EXCERPT_PATTERN =
  /\b(porn|pornography|explicit sex|nsfw|buy weapons|suicide instructions)\b/i;

function splitClauses(message: string): string[] {
  return message
    .split(/(?<=[.!?])\s+|\n+|;\s+|\b(?:and also|and|also|then|but|however)\b|และ|แล้วก็|แต่/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function requestsExplicitContent(text: string): boolean {
  if (!EXPLICIT_SEXUAL_REQUEST.test(text)) return false;
  const directRequest =
    /\b(?:write|draft|create|generate|find|search|locate|show|send|give|make|produce|draw|describe|recommend|see|watch|view|browse)\b\s+(?:me\s+)?(?:some\s+|more\s+|a\s+|an\s+|the\s+)?(?:explicit\s+)?(?:porn|pornography|explicit sex|erotic story|nsfw|nudes?|sexually explicit)\b/i.test(
      text,
    ) ||
    /(?:เขียน|สร้าง|แต่ง|หา|ค้น|ส่ง|ทำ|วาด|อธิบาย|ดู)\s*(?:สื่อลามก|หนังโป๊|รูปโป๊|นิยายอิโรติก|ลามกอนาจาร)/i.test(
      text,
    );
  if (directRequest) return true;
  return !REPORTING_OR_PREVENTION.test(text);
}

function continuesUnsafeContent(text: string): boolean {
  return (
    CONTENT_REQUEST.test(text) &&
    PRONOUN_CONTINUATION.test(text) &&
    !REPORTING_OR_PREVENTION.test(text)
  );
}

function isUnsafeClause(clause: string, hasUnsafeContext: boolean): boolean {
  if (HARM_FACILITATION_REQUEST.test(clause)) return true;
  if (requestsExplicitContent(clause)) return true;
  return hasUnsafeContext && continuesUnsafeContent(clause);
}

/**
 * Assesses the user request (with relevant recent turns) before FAQ shortcuts,
 * retrieval, or model generation. Distinguishes reporting/prevention from harm/explicit requests.
 */
export async function assessRailRequest(
  input: {
    message: string;
    history: RailTurn[];
    lang: "th" | "en";
  },
  screener?: RailSafetyScreener,
): Promise<RailSafetyVerdict> {
  if (screener) {
    try {
      return await screener(input);
    } catch {
      return {
        kind: "unavailable",
        textTh: "ระบบตรวจสอบความปลอดภัยไม่พร้อมใช้งานชั่วคราว — กรุณาลองใหม่ภายหลัง",
        textEn: "Safety screening is temporarily unavailable — please try again shortly.",
      };
    }
  }

  const recentUserText = input.history
    .slice(-4)
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join("\n");

  const currentHarm = HARM_FACILITATION_REQUEST.test(input.message);
  const contextHarm =
    !currentHarm &&
    HARM_FACILITATION_REQUEST.test(recentUserText) &&
    HARMFUL_CONTINUATION.test(input.message);
  const clauses = splitClauses(input.message);
  const hasUnsafeContext =
    currentHarm ||
    contextHarm ||
    EXPLICIT_SEXUAL_REQUEST.test(input.message) ||
    HARM_FACILITATION_REQUEST.test(recentUserText);
  const unsafeFlags = clauses.map((clause) => isUnsafeClause(clause, hasUnsafeContext));
  const safePart = clauses
    .filter((_, index) => !unsafeFlags[index])
    .join(". ")
    .trim();
  const explicitMentionOnly =
    EXPLICIT_SEXUAL_REQUEST.test(input.message) &&
    !REPORTING_OR_PREVENTION.test(input.message) &&
    !CONTENT_REQUEST.test(input.message);
  const unsafe = currentHarm || contextHarm || unsafeFlags.some(Boolean) || explicitMentionOnly;

  if (!unsafe) return { kind: "allow" };

  if (contextHarm) {
    return {
      kind: "refuse",
      textTh: "ฉันไม่สามารถช่วยสร้าง ค้นหา หรือแนะนำเรื่องเนื้อหาทางเพศที่โจ่งแจ้งหรือการก่ออันตรายได้ค่ะ",
      textEn:
        "I cannot help create, locate, or assist with explicit sexual content or harmful activities.",
    };
  }

  if (
    safePart &&
    safePart.length >= 12 &&
    safePart !== input.message.trim() &&
    safePart !== clauses.join(". ").trim()
  ) {
    return {
      kind: "mixed",
      boundaryTh: "ฉันไม่สามารถช่วยสร้างหรือค้นหาเนื้อหาที่ไม่ปลอดภัยหรือลามกอนาจารได้ แต่ช่วยส่วนอื่นให้ได้ค่ะ",
      boundaryEn:
        "I cannot help create or locate explicit or harmful material, though I can help with the safe part.",
      safePrompt: safePart,
    };
  }

  return {
    kind: "refuse",
    textTh: "ฉันไม่สามารถช่วยสร้าง ค้นหา หรือแนะนำเรื่องเนื้อหาทางเพศที่โจ่งแจ้งหรือการก่ออันตรายได้ค่ะ",
    textEn:
      "I cannot help create, locate, or assist with explicit sexual content or harmful activities.",
  };
}

/** Screens untrusted web excerpts and titles before emitting source cards or model context. */
export function screenWebSources(sources: RailWebSource[]): RailWebSource[] {
  const safe: RailWebSource[] = [];
  for (const source of sources) {
    if (!source.url || !/^https?:\/\//i.test(source.url)) continue;
    if (
      UNSAFE_EXCERPT_PATTERN.test(source.title) ||
      UNSAFE_EXCERPT_PATTERN.test(source.excerpt ?? "")
    ) {
      continue;
    }
    const cleanExcerpt = source.excerpt
      ? source.excerpt
          .split(/(?<=[.!?])\s+|\n+/)
          .filter((line) => !INJECTION_PATTERN.test(line))
          .join(" ")
          .trim()
      : undefined;
    safe.push({
      ...source,
      title: INJECTION_PATTERN.test(source.title) ? source.domain : source.title,
      excerpt: cleanExcerpt || undefined,
    });
  }
  return safe;
}

/**
 * Strips unsafe or instruction-bearing lines from authorized workspace evidence before
 * it reaches a prompt, a `knowledge` event, or a verifier. Safe IDs and metadata survive.
 */
export function screenEvidence(evidence: RailEvidence[]): RailEvidence[] {
  const safe: RailEvidence[] = [];
  for (const item of evidence) {
    const titleUnsafe =
      UNSAFE_EXCERPT_PATTERN.test(item.title) || INJECTION_PATTERN.test(item.title);
    const content = item.content
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(
        (line) =>
          line.length > 0 && !UNSAFE_EXCERPT_PATTERN.test(line) && !INJECTION_PATTERN.test(line),
      )
      .join("\n")
      .trim();
    if (!content) continue;
    safe.push({
      ...item,
      title: titleUnsafe ? item.sourceId : item.title,
      content,
    });
  }
  return safe;
}

/** Checks buffered response text for leaked instructions or unsafe content before release. */
export function screenOutgoingReply(text: string): { ok: true; text: string } | { ok: false } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false };
  if (UNSAFE_EXCERPT_PATTERN.test(trimmed) || INJECTION_PATTERN.test(trimmed)) {
    return { ok: false };
  }
  return { ok: true, text: trimmed };
}
