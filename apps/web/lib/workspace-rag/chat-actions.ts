/**
 * Pure 1-click action payload builders for Raily chat replies.
 *
 * Turns one question + assistant reply into the payloads the existing
 * endpoints already accept — a workspace to-do (`POST /api/lead/todos`),
 * a knowledge Brief note (`POST /api/workspace/knowledge`), and share-link
 * keywords (`POST /api/workspace/share`). Pure and deterministic: safe for
 * the browser bundle, server code, and offline tests. Never throws on
 * empty input; titles fall back instead of returning an empty string the
 * to-do endpoint would reject.
 */

export type TaskPayloadFromReply = {
  title: string;
  rationale: string;
  priority: "medium";
};

export type BriefPayloadFromReply = {
  source_type: "note";
  sourceType: "note";
  source_name: string;
  sourceName: string;
  title: string;
  text: string;
  content: string;
};

export const TASK_TITLE_MAX_CHARS = 280;
export const TASK_RATIONALE_MAX_CHARS = 950;
export const BRIEF_TITLE_MAX_CHARS = 200;
export const SHARE_KEYWORDS_MAX = 5;

const FALLBACK_TASK_TITLE = "งานจากคำตอบ Raily";
const FALLBACK_BRIEF_TITLE = "บันทึกจาก Raily";

function asText(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function truncate(value: string, maxChars: number): string {
  return value.length > maxChars ? value.slice(0, maxChars).trimEnd() : value;
}

/** First non-empty line with markdown/list markers stripped, whitespace collapsed. */
function firstInlineText(value: string): string {
  for (const line of value.split(/\r?\n/)) {
    const cleaned = line
      .replace(/^\s{0,3}#{1,6}\s*/, "")
      .replace(/^\s*[-*•]\s+/, "")
      .replace(/^\s*\d+[.)]\s+/, "")
      .replace(/\*\*/g, "")
      .replace(/`/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned) return cleaned;
  }
  return "";
}

function toDate(now?: Date | string | number): Date {
  if (now === undefined || now === null) return new Date();
  const parsed = now instanceof Date ? now : new Date(now);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * To-do payload for `POST /api/lead/todos`: short title from the question
 * (falling back to the reply's first line), rationale keeping both sides,
 * always medium priority.
 */
export function buildTaskPayloadFromReply(question: string, reply: string): TaskPayloadFromReply {
  const questionText = asText(question);
  const replyText = asText(reply);
  const titleSource =
    firstInlineText(questionText) || firstInlineText(replyText) || FALLBACK_TASK_TITLE;
  const title = truncate(titleSource, TASK_TITLE_MAX_CHARS) || FALLBACK_TASK_TITLE;

  const parts: string[] = [];
  if (questionText.trim()) parts.push(`คำถาม: ${questionText.trim()}`);
  if (replyText.trim()) parts.push(`${parts.length ? "คำตอบ: " : ""}${replyText.trim()}`);
  const rationale = truncate(parts.join("\n\n"), TASK_RATIONALE_MAX_CHARS);

  return { title, rationale, priority: "medium" };
}

/**
 * Brief payload for `POST /api/workspace/knowledge`: a `note` document whose
 * name is the Thai `Raily Brief: …` title and whose body is markdown keeping
 * the question, the reply, and the save timestamp. Both snake_case and
 * camelCase field names are included because the endpoint accepts either.
 */
export function buildBriefPayloadFromReply(
  question: string,
  reply: string,
  now?: Date | string | number,
): BriefPayloadFromReply {
  const questionText = asText(question);
  const replyText = asText(reply);
  const titleSource =
    firstInlineText(questionText) || firstInlineText(replyText) || FALLBACK_BRIEF_TITLE;
  const title = truncate(`Raily Brief: ${titleSource}`, BRIEF_TITLE_MAX_CHARS);

  const body = [
    `# ${title}`,
    "",
    `_บันทึกเมื่อ ${toDate(now).toISOString()}_`,
    "",
    "## คำถาม",
    "",
    questionText.trim() || "—",
    "",
    "## คำตอบจาก Raily",
    "",
    replyText.trim() || "—",
    "",
  ].join("\n");

  return {
    source_type: "note",
    sourceType: "note",
    source_name: title,
    sourceName: title,
    title,
    text: body,
    content: body,
  };
}

const STOPWORDS_EN = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "you",
  "your",
  "are",
  "our",
  "can",
  "will",
  "what",
  "when",
  "where",
  "how",
  "why",
  "who",
  "into",
  "about",
  "have",
  "has",
  "been",
  "does",
  "did",
  "should",
  "would",
  "could",
  "there",
  "their",
  "them",
  "then",
  "than",
  "also",
  "just",
]);

const STOPWORDS_TH = new Set([
  "สำหรับ",
  "เกี่ยวกับ",
  "อย่างไร",
  "ระหว่าง",
  "เนื่องจาก",
  "สามารถ",
  "ต้องการ",
  "ควรจะ",
  "ไหน",
  "อะไร",
  "เมื่อไร",
]);

/**
 * Up to five share keywords from the question + reply. Question terms are
 * weighted above reply terms; frequent meaningful terms win, stopwords and
 * duplicates are dropped, and ties keep first-appearance order.
 */
export function extractShareKeywordsFromReply(question: string, reply: string): string[] {
  const scores = new Map<string, { display: string; score: number; order: number }>();
  let order = 0;

  const collect = (text: string, weight: number) => {
    const tokens = text.toLowerCase().match(/[a-z][a-z0-9-]{2,}|[\u0e00-\u0e7f]{3,}/g) ?? [];
    for (const token of tokens) {
      if (STOPWORDS_EN.has(token) || STOPWORDS_TH.has(token)) continue;
      const existing = scores.get(token);
      if (existing) {
        existing.score += weight;
      } else {
        scores.set(token, { display: token, score: weight, order });
        order += 1;
      }
    }
  };

  collect(asText(question), 3);
  collect(asText(reply), 1);

  return [...scores.values()]
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, SHARE_KEYWORDS_MAX)
    .map((entry) => entry.display);
}
