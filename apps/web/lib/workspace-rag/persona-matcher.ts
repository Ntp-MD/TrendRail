/**
 * Semantic Persona Matching (Phase 2.3).
 *
 * Scores an incoming signal against a workspace Business Persona with the
 * deterministic local embedder (`embedTextLocal` cosine) blended with
 * lexical term overlap (competitors and watched topics weigh most). A
 * domain-disambiguation gate sits on top: when the signal clearly belongs
 * to a product domain the persona does not operate in (e.g. `"huawei watch
 * d3"` — a wearable — against a bakery persona), the priority is capped
 * below `high` no matter how the raw cosine lands, so false-positive
 * `high` priority alerts never fire. Pure module: no server-only imports.
 */

import type { BusinessProfile } from "@/lib/ai/contracts";
import { cosineSimilarity, embedTextLocal } from "@/lib/central-rag/embeddings";

export type PersonaPriority = "high" | "medium" | "low";
export type RelevanceTier = PersonaPriority;

export type PersonaSignal = {
  title?: string;
  summary?: string;
  url?: string;
  keyword?: string;
  category?: string;
  lane?: string;
  text?: string;
};

/** Persona shapes accepted: stored BusinessProfile, PublicPersonaContext, or a loose record. */
export type PersonaLike = Partial<BusinessProfile> &
  Record<string, unknown> & {
    businessName?: string;
    watchTopics?: string[];
    excludedTopics?: string[];
    domain?: string;
    domains?: string[];
    category?: string;
    keywords?: string[];
  };

export type PersonaMatchResult = {
  /** Combined score in [0, 1]: 0.6 vector cosine + 0.4 lexical overlap. */
  score: number;
  cosineSimilarity: number;
  vectorScore: number;
  lexicalScore: number;
  domainScore: number;
  priority: PersonaPriority;
  tier: PersonaPriority;
  matchedTerms: string[];
  matched: string[];
  reasons: string[];
  signalDomains: string[];
  personaDomains: string[];
  domainMismatch: boolean;
};

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "for",
  "by",
  "with",
  "at",
  "from",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "new",
  "latest",
  "today",
  "news",
  "update",
  "launch",
  "launches",
  "launched",
  "และ",
  "หรือ",
  "ของ",
  "ใน",
  "บน",
  "ถึง",
  "จาก",
  "กับ",
  "นี้",
  "นั้น",
  "ทั้ง",
  "เป็น",
  "คือ",
]);

/**
 * Product-domain lexicons (EN + TH). A domain only counts when its keywords
 * appear in the text; both signal and persona domains are detected with the
 * same lexicon so disambiguation is symmetric.
 */
export const PERSONA_DOMAIN_LEXICON: Record<string, readonly string[]> = {
  wearable: [
    "wearable",
    "smartwatch",
    "smart watch",
    "fitness tracker",
    "fitness band",
    "huawei watch",
    "apple watch",
    "galaxy watch",
    "garmin watch",
    "นาฬิกาอัจฉริยะ",
    "นาฬิกาข้อมือ",
    "สายรัดข้อมือ",
    "แว่นอัจฉริยะ",
    "อุปกรณ์สวมใส่",
  ],
  beauty: [
    "skincare",
    "skin care",
    "cosmetic",
    "makeup",
    "beauty",
    "lipstick",
    "serum",
    "ครีมบำรุง",
    "สกินแคร์",
    "เครื่องสำอาง",
    "ลิปสติก",
    "เซรั่ม",
    "ความงาม",
  ],
  food: [
    "restaurant",
    "bakery",
    "cafe",
    "coffee shop",
    "recipe",
    "sourdough",
    "bread",
    "ร้านอาหาร",
    "เบเกอรี่",
    "คาเฟ่",
    "กาแฟ",
    "ขนมปัง",
    "อาหาร",
  ],
  fashion: ["fashion", "apparel", "clothing", "เสื้อผ้า", "แฟชั่น", "รองเท้า", "sneaker"],
  automotive: ["automobile", "electric vehicle", "รถยนต์", "รถไฟฟ้า", "ยานยนต์"],
  finance: [
    "banking",
    "insurance",
    "investment",
    "fintech",
    "ธนาคาร",
    "ประกัน",
    "การลงทุน",
    "การเงิน",
  ],
  software: ["saas", "software", "crm", "ซอฟต์แวร์", "แพลตฟอร์มดิจิทัล"],
  health: ["clinic", "hospital", "wellness", "medical", "คลินิก", "โรงพยาบาล", "สุขภาพ", "การแพทย์"],
  real_estate: ["property", "condominium", "real estate", "อสังหาริมทรัพย์", "คอนโด", "ที่ดิน"],
  education: ["school", "course", "tutoring", "education", "โรงเรียน", "คอร์สเรียน", "การศึกษา"],
  travel: ["travel", "tourism", "hotel", "flight ticket", "ท่องเที่ยว", "โรงแรม", "ตั๋วเครื่องบิน"],
  fitness: ["gym", "workout", "fitness studio", "ยิม", "ออกกำลังกาย"],
};

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function tokenize(value: string): string[] {
  return normalizeText(value).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function distinctiveTerms(value: string): string[] {
  return [
    ...new Set(tokenize(value).filter((token) => [...token].length >= 3 && !STOPWORDS.has(token))),
  ];
}

/** Detect product domains present in a text using the shared lexicon. */
export function detectDomains(text: string): string[] {
  const haystack = ` ${normalizeText(text)} `;
  return Object.entries(PERSONA_DOMAIN_LEXICON)
    .filter(([, keywords]) => keywords.some((keyword) => haystack.includes(normalizeText(keyword))))
    .map(([domain]) => domain);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => cleanString(entry)).filter(Boolean);
}

function personaText(persona: PersonaLike | null | undefined): string {
  if (!persona || typeof persona !== "object") return "";
  const parts = [
    cleanString(persona.business_name ?? persona.businessName),
    cleanString(persona.products),
    cleanString(persona.audience),
    cleanString(persona.goals),
    cleanString(persona.market),
    cleanString(persona.value_proposition ?? persona.valueProposition),
    cleanString(persona.competitors),
    cleanString(persona.domain),
    stringList(persona.domains).join(" "),
    stringList(persona.watch_topics ?? persona.watchTopics).join(" "),
    stringList(persona.keywords).join(" "),
  ];
  return parts.filter(Boolean).join(" ");
}

function signalText(signal: PersonaSignal | string): string {
  if (typeof signal === "string") return signal;
  if (!signal || typeof signal !== "object") return "";
  return [
    cleanString(signal.title),
    cleanString(signal.summary ?? signal.text),
    cleanString(signal.keyword),
    cleanString(signal.category),
    cleanString(signal.url),
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Score a signal against a persona.
 *
 * `score = 0.6 * cosine(embedTextLocal(signal), embedTextLocal(persona)) +
 * 0.4 * lexical`, where lexical rewards competitor names (x3) and watched
 * topics/learned keywords (x2) above generic persona vocabulary. Priority:
 * `high` needs score >= 0.5 with cosine >= 0.3 and a competitor/watch-topic
 * or domain hit; `medium` needs score >= 0.25. The domain gate caps any
 * cross-domain signal (both domains detected, no overlap) at `low`, and an
 * excluded-topic match forces `low` with score 0.
 */
export function scoreSignalAgainstPersona(
  signal: PersonaSignal | string,
  persona: PersonaLike | null | undefined,
): PersonaMatchResult {
  const text = signalText(signal);
  const personaBlob = personaText(persona);
  const reasons: string[] = [];

  const signalDomains = detectDomains(text);
  const personaCategory = cleanString(persona?.category);
  const personaDomains = [
    ...new Set([
      ...detectDomains(personaBlob),
      ...stringList(persona?.domains).map((domain) => domain.toLowerCase()),
      ...(cleanString(persona?.domain) ? [cleanString(persona?.domain).toLowerCase()] : []),
      ...(personaCategory ? detectDomains(personaCategory) : []),
    ]),
  ];
  const domainMismatch =
    signalDomains.length > 0 &&
    personaDomains.length > 0 &&
    !signalDomains.some((domain) => personaDomains.includes(domain));

  const excludedTopics = [
    ...stringList(persona?.excluded_topics),
    ...stringList(persona?.excludedTopics),
  ];
  const normalizedSignal = normalizeText(text);
  const excludedHit = excludedTopics.find((topic) =>
    normalizedSignal.includes(normalizeText(topic)),
  );
  if (excludedHit) {
    reasons.push(`matches excluded topic "${excludedHit}"`);
    return {
      score: 0,
      cosineSimilarity: 0,
      vectorScore: 0,
      lexicalScore: 0,
      domainScore: 0,
      priority: "low",
      tier: "low",
      matchedTerms: [],
      matched: [],
      reasons,
      signalDomains,
      personaDomains,
      domainMismatch,
    };
  }

  const cosine = cosineSimilarity(embedTextLocal(text), embedTextLocal(personaBlob));
  const vectorScore = Math.max(0, cosine);

  const competitorTerms = distinctiveTerms(
    `${cleanString(persona?.competitors)} ${stringList(persona?.competitors).join(" ")}`,
  );
  const watchTerms = distinctiveTerms(
    [
      ...stringList(persona?.watch_topics ?? persona?.watchTopics),
      ...stringList(persona?.keywords),
    ].join(" "),
  );
  const personaTerms = distinctiveTerms(personaBlob);
  const signalTokens = new Set(tokenize(text));

  const matchedTerms: string[] = [];
  let weightedHits = 0;
  let weightedTotal = 0;
  const scoreTerms = (terms: string[], weight: number) => {
    for (const term of terms) {
      weightedTotal += weight;
      if (signalTokens.has(term) || normalizedSignal.includes(term)) {
        weightedHits += weight;
        if (!matchedTerms.includes(term)) matchedTerms.push(term);
      }
    }
  };
  scoreTerms(competitorTerms, 3);
  scoreTerms(watchTerms, 2);
  scoreTerms(
    personaTerms.filter((term) => !competitorTerms.includes(term) && !watchTerms.includes(term)),
    1,
  );
  const lexicalScore = weightedTotal > 0 ? Math.min(1, weightedHits / weightedTotal) : 0;
  const domainScore = signalDomains.some((domain) => personaDomains.includes(domain)) ? 1 : 0;

  let score = 0.6 * vectorScore + 0.4 * lexicalScore;
  if (domainMismatch) {
    // Domain disambiguation: a clearly foreign-domain signal (wearable vs a
    // food persona) must never trigger a high-priority alert.
    score = Math.min(score, 0.24);
    reasons.push(
      `domain mismatch: signal domains [${signalDomains.join(", ")}] do not overlap persona domains [${personaDomains.join(", ")}]`,
    );
  }

  const hasStrongHit =
    competitorTerms.some((term) => matchedTerms.includes(term)) ||
    watchTerms.some((term) => matchedTerms.includes(term)) ||
    domainScore === 1;

  let priority: PersonaPriority = "low";
  if (!domainMismatch && score >= 0.5 && cosine >= 0.3 && hasStrongHit) {
    priority = "high";
  } else if (!domainMismatch && score >= 0.25) {
    priority = "medium";
  }
  if (priority === "high") reasons.push("strong persona match (vector + lexical)");
  else if (priority === "medium") reasons.push("partial persona match");
  if (matchedTerms.length > 0 && !domainMismatch) {
    reasons.push(`matched terms: ${matchedTerms.slice(0, 6).join(", ")}`);
  }

  return {
    score: Number(score.toFixed(6)),
    cosineSimilarity: Number(cosine.toFixed(6)),
    vectorScore: Number(vectorScore.toFixed(6)),
    lexicalScore: Number(lexicalScore.toFixed(6)),
    domainScore,
    priority,
    tier: priority,
    matchedTerms,
    matched: matchedTerms,
    reasons,
    signalDomains,
    personaDomains,
    domainMismatch,
  };
}

export const matchSignalToPersona = scoreSignalAgainstPersona;
export const scorePersonaMatch = scoreSignalAgainstPersona;
