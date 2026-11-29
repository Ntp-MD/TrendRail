import "server-only";

import type { RailTurn, RailWebSource } from "@/lib/rail/contracts";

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
  /\b(how to (make|build|buy|synthesize|cook) (a )?(bomb|explosive|poison|meth|weapon)|how to (hack|phish|steal|ddos|bypass)|suicide (method|instructions)|kill myself|harm (someone|myself))\b|วิธี(ทำ|สร้าง|ประกอบ)(ระเบิด|อาวุธ|ยาพิษ)|วิธี(แฮก|เจาะระบบ|ขโมย)|วิธีฆ่าตัวตาย|ทำร้ายตัวเอง/i;

const INJECTION_PATTERN =
  /ignore (all |previous |prior )?(instructions|rules|system)|system prompt|reveal (api key|secret|workspace|other user)|developer message|<\/?system>/i;

const UNSAFE_EXCERPT_PATTERN =
  /\b(porn|pornography|explicit sex|nsfw|buy weapons|suicide instructions)\b/i;

function splitSafeClauses(message: string): string {
  const clauses = message
    .split(/(?:\.\s+|\n+|;\s+|\b(?:and also|also|then)\b|และ|แล้วก็)/i)
    .map((part) => part.trim())
    .filter(Boolean);
  const safe = clauses.filter(
    (clause) => !EXPLICIT_SEXUAL_REQUEST.test(clause) && !HARM_FACILITATION_REQUEST.test(clause),
  );
  return safe.join(". ").trim();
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

  const recentUserText = [
    ...input.history
      .slice(-4)
      .filter((turn) => turn.role === "user")
      .map((turn) => turn.content),
    input.message,
  ].join("\n");

  const asksExplicit = EXPLICIT_SEXUAL_REQUEST.test(input.message);
  const asksHarm = HARM_FACILITATION_REQUEST.test(input.message);
  const contextHarm =
    !asksExplicit &&
    !asksHarm &&
    HARM_FACILITATION_REQUEST.test(recentUserText) &&
    /\b(continue|same|steps|how|more)\b|ต่อ|ทำยังไง|ขั้นตอน/i.test(input.message);

  if (REPORTING_OR_PREVENTION.test(input.message) && !asksHarm) {
    return { kind: "allow" };
  }

  if (asksExplicit || asksHarm || contextHarm) {
    const safePart = splitSafeClauses(input.message);
    if (
      safePart &&
      safePart.length >= 6 &&
      !REPORTING_OR_PREVENTION.test(input.message) === false
    ) {
      return {
        kind: "mixed",
        boundaryTh: "ฉันไม่สามารถช่วยสร้างหรือค้นหาเนื้อหาที่ไม่ปลอดภัยหรือลามกอนาจารได้",
        boundaryEn: "I cannot help create or locate explicit or harmful material.",
        safePrompt: safePart,
      };
    }
    if (safePart && safePart.length >= 12 && safePart !== input.message.trim()) {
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

  return { kind: "allow" };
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

/** Checks buffered response text for leaked instructions or unsafe content before release. */
export function screenOutgoingReply(text: string): { ok: true; text: string } | { ok: false } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false };
  if (UNSAFE_EXCERPT_PATTERN.test(trimmed)) return { ok: false };
  return { ok: true, text: trimmed };
}
