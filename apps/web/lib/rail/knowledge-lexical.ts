const STOPWORDS = new Set([
  "the",
  "and",
  "or",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "is",
  "are",
  "what",
  "how",
  "why",
  "เมื่อไร",
  "อะไร",
  "อย่างไร",
  "ทำไม",
  "ไหม",
  "ครับ",
  "ค่ะ",
  "คะ",
  "และ",
  "กับ",
  "ว่า",
  "ของ",
  "ที่",
  "เป็น",
  "คือ",
  "ได้",
  "มี",
  "ใน",
  "จาก",
]);

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function tokens(value: string): string[] {
  return value.split(" ").filter((token) => token && !STOPWORDS.has(token));
}

function coverage(queryTokens: string[], value: string): number {
  if (!queryTokens.length) return 0;
  const matched = queryTokens.filter((token) => value.includes(token)).length;
  return matched / queryTokens.length;
}

export function lexicalScore(input: { query: string; title: string; content: string }): number {
  const query = normalize(input.query);
  if (!query) return 0;
  const queryTokens = tokens(query);
  if (!queryTokens.length) return 0;
  const title = normalize(input.title);
  const content = normalize(input.content);
  if (title === query) return 1;
  if (title.includes(query)) return 0.92;
  if (content.includes(query)) return 0.68;
  const titleCoverage = coverage(queryTokens, title);
  const contentCoverage = coverage(queryTokens, content);
  const score = titleCoverage * 0.55 + contentCoverage * 0.35;
  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}
