/**
 * Guest free-chat → onboarding persona handoff (Phase 2.4).
 *
 * A guest who asks a marketing question in the free central chat and then
 * signs in lands in the workspace with `?handoffPrompt=<their question>`.
 * `buildPersonaDraftFromPrompt` turns that free-text prompt into a pre-drafted
 * Business Persona (the same shape Settings stores as `BusinessProfile`) so
 * onboarding starts from what the guest already said instead of a blank form:
 * products/services, audience, goal, market, and competitors are extracted
 * with deterministic EN/TH heuristics, and the original prompt is kept as a
 * watch topic. Pure module: safe for server, client, and offline tests.
 */

import type { BusinessProfile } from "@/lib/ai/contracts";

export type PersonaDraft = BusinessProfile;

export const HANDOFF_PROMPT_MAX_CHARS = 1000;

const CITY_OR_MARKET_RE =
  /\b(?:Bangkok|Chiang Mai|Chiang Rai|Phuket|Pattaya|Khon Kaen|Nakhon Ratchasima|Songkhla|Thailand|Thai market)\b|กรุงเทพ(?:มหานคร)?|เชียงใหม่|เชียงราย|ภูเก็ต|พัทยา|ขอนแก่น|นครราชสีมา|โคราช|สงขลา|ประเทศไทย|ตลาดไทย/gi;

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function truncate(value: string, maxChars: number): string {
  const text = clean(value);
  return text.length > maxChars ? text.slice(0, maxChars).trim() : text;
}

/** First capture of the first matching pattern, trimmed and capped; "" when none. */
function firstMatch(text: string, patterns: readonly RegExp[], maxChars: number): string {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const value = match?.[1] ? clean(match[1]) : "";
    if (value) return truncate(value.replace(/[.!?,;]+$/u, "").trim(), maxChars);
  }
  return "";
}

/** Split a comma/branch separated list (EN + TH separators), deduped and capped. */
function splitList(value: string, maxItems = 6, maxItemChars = 60): string[] {
  const items = value
    .split(/,|\/|;|\bwith\b|\band\b|และ|กับ|รวมถึง/gi)
    .map((item) => clean(item).replace(/^[-\u2022*]\s*/, ""))
    .filter((item) => item.length >= 2 && item.length <= maxItemChars + 40);
  return [...new Set(items.map((item) => truncate(item, maxItemChars)))].slice(0, maxItems);
}

function extractBusinessName(prompt: string): string {
  return firstMatch(
    prompt,
    [
      /\b(?:business|brand|shop|store|company|restaurant|cafe|bakery) name(?:d| is called)?\s+(?:is\s+)?["'\u201c]?([^"'.\n,;]{2,60})/i,
      /\bcalled\s+["'\u201c]?([^"'.\n,;]{2,60})/i,
      /ร้าน(?:ชื่อ)?\s*["'\u201c]?([^\s"'.,;]{2,60})/u,
      /แบรนด์ชื่อ\s*["'\u201c]?([^\s"'.,;]{2,60})/u,
      /ชื่อธุรกิจ\s*(?:คือ\s*)?["'\u201c]?([^\s"'.,;]{2,60})/u,
    ],
    200,
  );
}

function extractProducts(prompt: string): string {
  const matched = firstMatch(
    prompt,
    [
      /\b(?:we |i )?(?:sell|selling|sells|offer|offering|provides|provide|make|making)\s+(?:a |an |the )?([^.;\n]{3,200}?)(?=\s+(?:to|for|in|targeting)\b|[.;\n]|$)/i,
      /\bproducts?(?:\s+are|\s+is|:)\s*([^.;\n]{3,200})/i,
      /\b(?:run|running|operate|operating)\s+(?:a |an |the )?([^.;\n]{3,200}?)(?=\s+(?:selling|offering|providing|to|for|in|targeting)\b|[.;\n]|$)/i,
      /(?:ขาย|ทำ|ให้บริการ|ผลิต)\s*([^.;\n]{2,200}?)(?=\s+(?:ให้|สำหรับ|แก่|ใน)\b|[.;\n]|$)/u,
      /สินค้า(?:คือ|:)\s*([^.;\n]{2,200})/u,
    ],
    500,
  );
  return matched;
}

function extractAudience(prompt: string): string {
  return firstMatch(
    prompt,
    [
      /\b(?:target audience|audience|customers?|clients?|users?)\s*(?:are|is|:)?\s*([^.;\n]{3,160})/i,
      /\bfor\s+([^.;\n]{3,160}?)(?=\s+(?:who|that|in order|to help)\b|[.;\n]|$)/i,
      /\bto\s+(?!(?:increase|grow|boost|improve|reach|sell|get|attract|make|create)\b)([^.;\n]{3,120})/i,
      /กลุ่ม(?:ลูกค้า|เป้าหมาย)(?:คือ|:)?\s*([^.;\n]{2,160})/u,
      /(?:สำหรับ|ให้)\s*([^.;\n]{2,160}?)(?=\s+(?:ที่|ซึ่ง)\b|[.;\n]|$)/u,
    ],
    500,
  );
}

function extractGoals(prompt: string): string {
  return firstMatch(
    prompt,
    [
      /\b(?:goal is|goals?|aim|want|wants|need|needs|looking)\s+(?:to\s+)?([^.;\n]{3,200})/i,
      /\b(to\s+(?:increase|grow|boost|improve|reach|sell|get|attract)\b[^.;\n]{0,160})/i,
      /(?:เป้าหมาย(?:คือ|:)?|อยาก(?:จะ)?|ต้องการ)\s*([^.;\n]{2,200})/u,
    ],
    500,
  );
}

function extractCompetitors(prompt: string): string {
  const matched = firstMatch(
    prompt,
    [
      /\bcompetitors?(?:\s+are|\s+include|:)?\s*([^.;\n]{2,200})/i,
      /\bcompeting with\s+([^.;\n]{2,200})/i,
      /คู่แข่ง(?:คือ|:)?\s*([^.;\n]{2,200})/u,
    ],
    500,
  );
  if (!matched) return "";
  return splitList(matched, 6, 80).join(", ");
}

function extractWatchTopics(prompt: string): string[] {
  const quoted = [...prompt.matchAll(/["'\u201c]([^"'\u201d]{3,80})["'\u201d]/g)].map((match) =>
    clean(match[1] ?? ""),
  );
  const topics = [...quoted];
  // Salient topic phrases after "about/on/trend" in either language.
  const about = firstMatch(
    prompt,
    [
      /\b(?:about|on|trends? (?:in|about)|interested in)\s+([^.;\n]{3,120})/i,
      /เกี่ยวกับ\s*([^.;\n]{2,120})/u,
    ],
    120,
  );
  if (about) topics.push(...splitList(about, 3, 60));
  return [...new Set(topics.filter(Boolean))].slice(0, 8);
}

function extractMarket(prompt: string): string {
  const matches = prompt.match(CITY_OR_MARKET_RE) ?? [];
  const unique = [...new Set(matches.map((match) => clean(match)))];
  return unique.slice(0, 3).join(", ");
}

/**
 * Pre-draft a Business Persona from a guest free-chat prompt. Never throws:
 * an empty prompt yields an empty draft (still `persona_status: "draft"`),
 * and when no structured field can be extracted the prompt itself becomes
 * the products field so onboarding never starts from nothing.
 */
export function buildPersonaDraftFromPrompt(prompt: string): PersonaDraft {
  const source = String(prompt ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, HANDOFF_PROMPT_MAX_CHARS);
  const products = extractProducts(source);
  const audience = extractAudience(source);
  const goals = extractGoals(source);
  const market = extractMarket(source);
  const competitors = extractCompetitors(source);
  const watchTopics = extractWatchTopics(source);

  const fallbackProducts = products || audience || goals ? products : truncate(source, 500);

  return {
    business_name: extractBusinessName(source),
    products: fallbackProducts,
    audience,
    goals,
    ...(market ? { market } : {}),
    competitors: competitors || null,
    tone: "casual",
    persona_status: "draft",
    ...(watchTopics.length > 0 ? { watch_topics: watchTopics } : {}),
    internal_notes: source ? `ร่างจากคำถาม Free Chat: ${source}` : null,
  };
}

export const buildPersonaDraftFromHandoff = buildPersonaDraftFromPrompt;

/**
 * Read the `handoffPrompt` value from URL search params (string, URLSearchParams,
 * or a plain record). Returns the trimmed prompt capped at 1000 chars, or "".
 */
export function readHandoffPromptFromSearchParams(
  params: URLSearchParams | Record<string, string | string[] | undefined> | null | undefined,
): string {
  if (!params) return "";
  let value: string | undefined;
  if (params instanceof URLSearchParams) {
    value = params.get("handoffPrompt") ?? undefined;
  } else {
    const raw = params.handoffPrompt;
    value = Array.isArray(raw) ? raw[0] : raw;
  }
  return clean(value ?? "").slice(0, HANDOFF_PROMPT_MAX_CHARS);
}
