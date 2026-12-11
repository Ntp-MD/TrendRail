/**
 * Deterministic Thai <-> English query expansion for central search.
 *
 * Most promoted chunks are English (World Bank indicators, Thai marketing
 * news in English), so a broad Thai question such as
 * "สรุปสัญญาณตลาดไทยและกำลังซื้อปีนี้" embeds far from those chunks and
 * used to answer "no data" with 0 sources. `expandCentralQuery` appends
 * glossary synonyms for matched terms so the embedding and the lexical
 * (RPC `p_query`) matching see both languages. Pure and offline: no
 * network, no randomness, no mutation of the input.
 *
 * Matching is a case-insensitive substring check against the original
 * query only (appended synonyms never re-trigger the glossary). Synonyms
 * are de-duplicated, in glossary order, and the result is capped at
 * `MAX_EXPANDED_QUERY_LENGTH` characters. A query with no glossary hit
 * is returned unchanged (subject to the same cap).
 */

export const MAX_EXPANDED_QUERY_LENGTH = 400;

export type CentralQueryGlossaryEntry = {
  /** Term matched case-insensitively as a substring of the query. */
  term: string;
  /** Synonyms appended, in order, when `term` matches. */
  synonyms: readonly string[];
};

/**
 * Thai -> English glossary first (in spec order), then the reverse
 * English -> Thai entries. Extend by adding entries; order controls
 * which synonyms are appended first when the length cap binds.
 */
export const CENTRAL_QUERY_GLOSSARY: readonly CentralQueryGlossaryEntry[] = [
  // Thai -> English
  { term: "กำลังซื้อ", synonyms: ["purchasing power", "consumer spending", "inflation"] },
  { term: "เงินเฟ้อ", synonyms: ["inflation", "consumer prices"] },
  { term: "เศรษฐกิจ", synonyms: ["economy", "GDP growth"] },
  { term: "จีดีพี", synonyms: ["GDP growth"] },
  { term: "GDP", synonyms: ["GDP growth"] },
  { term: "ตลาดไทย", synonyms: ["Thailand market", "marketing"] },
  { term: "ตลาด", synonyms: ["Thailand market", "marketing"] },
  { term: "ผู้บริโภค", synonyms: ["consumer"] },
  { term: "อินเทอร์เน็ต", synonyms: ["internet", "online", "digital"] },
  { term: "ออนไลน์", synonyms: ["internet", "online", "digital"] },
  { term: "ค่าเงิน", synonyms: ["exchange rate", "THB"] },
  { term: "บาท", synonyms: ["exchange rate", "THB"] },
  { term: "การตลาด", synonyms: ["marketing"] },
  { term: "แบรนด์", synonyms: ["brand"] },
  { term: "โฆษณา", synonyms: ["advertising"] },
  { term: "อีคอมเมิร์ซ", synonyms: ["ecommerce"] },
  { term: "ช้อปออนไลน์", synonyms: ["ecommerce"] },
  { term: "ค้าปลีก", synonyms: ["retail"] },
  { term: "เทรนด์", synonyms: ["trend"] },
  { term: "ไทย", synonyms: ["Thailand"] },
  // English -> Thai (reverse)
  { term: "purchasing power", synonyms: ["กำลังซื้อ"] },
  { term: "consumer spending", synonyms: ["กำลังซื้อ"] },
  { term: "consumer prices", synonyms: ["เงินเฟ้อ"] },
  { term: "inflation", synonyms: ["เงินเฟ้อ", "กำลังซื้อ"] },
  { term: "GDP growth", synonyms: ["เศรษฐกิจ", "จีดีพี"] },
  { term: "GDP", synonyms: ["จีดีพี"] },
  { term: "Thailand market", synonyms: ["ตลาดไทย", "ตลาด"] },
  { term: "marketing", synonyms: ["การตลาด", "ตลาดไทย", "ตลาด"] },
  { term: "economy", synonyms: ["เศรษฐกิจ"] },
  { term: "consumer", synonyms: ["ผู้บริโภค"] },
  { term: "internet", synonyms: ["อินเทอร์เน็ต", "ออนไลน์"] },
  { term: "online", synonyms: ["อินเทอร์เน็ต", "ออนไลน์"] },
  { term: "digital", synonyms: ["อินเทอร์เน็ต", "ออนไลน์"] },
  { term: "exchange rate", synonyms: ["ค่าเงิน", "บาท"] },
  { term: "THB", synonyms: ["ค่าเงิน", "บาท"] },
  { term: "Thailand", synonyms: ["ไทย", "ตลาดไทย"] },
  { term: "market", synonyms: ["ตลาด"] },
  { term: "advertising", synonyms: ["โฆษณา"] },
  { term: "ecommerce", synonyms: ["อีคอมเมิร์ซ", "ช้อปออนไลน์"] },
  { term: "retail", synonyms: ["ค้าปลีก"] },
  { term: "trend", synonyms: ["เทรนด์"] },
  { term: "brand", synonyms: ["แบรนด์"] },
];

/**
 * Return `query` plus appended synonyms for every glossary term it
 * contains (case-insensitive substring), de-duplicated and capped at
 * 400 characters. Synonyms already present in the query are not
 * re-appended. A query with no glossary hit is returned unchanged.
 */
export function expandCentralQuery(query: string): string {
  if (typeof query !== "string") return "";
  if (!query) return query;

  const lowerQuery = query.toLowerCase();
  const seen = new Set<string>();
  const additions: string[] = [];

  for (const entry of CENTRAL_QUERY_GLOSSARY) {
    const term = entry.term.toLowerCase();
    if (!term || !lowerQuery.includes(term)) continue;
    for (const synonym of entry.synonyms) {
      const cleanSynonym = synonym.trim();
      if (!cleanSynonym) continue;
      const key = cleanSynonym.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // Already in the query (e.g. "GDP growth" in a "GDP growth" query,
      // or Thai synonyms already present): do not append a duplicate.
      if (lowerQuery.includes(key)) continue;
      additions.push(cleanSynonym);
    }
  }

  if (additions.length === 0) {
    return query.slice(0, MAX_EXPANDED_QUERY_LENGTH);
  }

  let expanded = query;
  for (const addition of additions) {
    if (expanded.length + 1 + addition.length > MAX_EXPANDED_QUERY_LENGTH) continue;
    expanded += ` ${addition}`;
  }
  return expanded.slice(0, MAX_EXPANDED_QUERY_LENGTH);
}
