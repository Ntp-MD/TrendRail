/** Top-term counting for the Overview card; Thai needs word segmentation, not spaces. */

const EN_STOP = new Set(
  `the and for with from this that these those have what when your you our into more than then
   them they about which their there are was were will would can could should has had its it's
   not but all any each other some such only also just over under after before while very`
    .split(/\s+/)
    .filter(Boolean),
);

const TH_STOP = new Set([
  "และ",
  "หรือ",
  "ที่",
  "ของ",
  "ใน",
  "การ",
  "ความ",
  "ให้",
  "ได้",
  "ไม่",
  "เป็น",
  "กับ",
  "จาก",
  "นี้",
  "นั้น",
  "จะ",
  "ว่า",
  "โดย",
  "อย่าง",
  "เพื่อ",
  "มาก",
  "ขึ้น",
  "แล้ว",
  "อยู่",
  "ก็",
  "แต่",
  "มี",
  "ได้แก่",
  "ทำ",
  "ต้อง",
  "เมื่อ",
  "เพราะ",
  "ซึ่ง",
  "ทั้ง",
  "คือ",
  "แบบ",
  "ไว้",
  "ไป",
  "มา",
  "ดี",
  "ใหม่",
  "หนึ่ง",
  "ทุก",
  "คน",
  "ปี",
  "วัน",
  "ทาง",
  "ด้าน",
  "จาก",
  "กว่า",
  "นี่",
  "นั้น",
]);

const THAI = /[\u0E00-\u0E7F]/;
const EDGE_PUNCT = /^[.,:;!?()[\]{}"'`*·•…|/\\-]+|[.,:;!?()[\]{}"'`*·•…|/\\-]+$/g;

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;

function words(text: string): string[] {
  if (segmenter) {
    return [...segmenter.segment(text)]
      .filter((part) => part.isWordLike)
      .map((part) => part.segment);
  }
  return text.split(/\s+/);
}

function usable(token: string): boolean {
  if (!token) return false;
  if (THAI.test(token)) return token.length >= 2 && !TH_STOP.has(token);
  return token.length >= 4 && !EN_STOP.has(token) && /^[a-z0-9&+.-]+$/.test(token);
}

export type TermTrend = {
  word: string;
  count: number;
  previous: number;
  status: "new" | "rising" | "steady";
};

/** Tokenize one window exactly once into raw frequencies, shared by topTerms and Trends. */
export function termCounts(
  items: { title?: string | null; body?: string | null }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const text = `${item.title ?? ""} ${item.body ?? ""}`.toLowerCase();
    for (const raw of words(text)) {
      const token = raw.replace(EDGE_PUNCT, "").trim();
      if (!usable(token)) continue;
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }
  return counts;
}

export function topTerms(
  items: { title?: string | null; body?: string | null }[],
  limit = 12,
): [string, number][] {
  return [...termCounts(items).entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/**
 * Compare two windows from counts already produced by topTerms, so neither window is
 * tokenized again. Accepts any [word, count] iterable; re-sorting is stable and keeps the
 * original equal-count order and top-N behavior.
 */
export function termTrendsFromCounts(
  current: Iterable<[string, number]>,
  previous: Iterable<[string, number]> = [],
  limit = 24,
): TermTrend[] {
  const before = new Map(previous);
  return [...current]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word, count]) => {
      const earlier = before.get(word) ?? 0;
      const status: TermTrend["status"] =
        earlier === 0 ? "new" : count >= earlier * 1.5 ? "rising" : "steady";
      return { word, count, previous: earlier, status };
    });
}

/** Compare two equal windows; a term is new when absent before, rising at +50%. */
export function termTrends(
  current: { title?: string | null; body?: string | null }[],
  previous: { title?: string | null; body?: string | null }[] = [],
  limit = 24,
): TermTrend[] {
  return termTrendsFromCounts(topTerms(current, 500), topTerms(previous, 500), limit);
}
