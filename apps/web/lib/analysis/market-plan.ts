import type { BusinessProfile, CompetitorRecord } from "@/lib/ai/contracts";

export const MARKET_MAX_QUESTIONS = 4;
export const MARKET_RUN_MAX_CALLS = 6;
export const MARKET_QUESTION_MAX_CALLS = 2;

export type MarketQuestionKind = "discovery" | "sector" | "competitor";
export type MarketSource = "web" | "gnews";
export type MarketDecision =
  | "same-customers"
  | "requested-topic"
  | "market-direction"
  | "competitor-change";
export type MarketMissingFact = "recent-offer" | "dated-change" | "competitor-change";

export type MarketQuestion = {
  id: string;
  kind: MarketQuestionKind;
  query: string;
  sources: MarketSource[];
  decision: MarketDecision;
  missingFact: MarketMissingFact;
};

export type MarketPlan = {
  scopeKey: string;
  questions: MarketQuestion[];
  gaps: string[];
};

const THAI_MARKET = /thailand|ไทย/i;

function clean(value: unknown, max = 256): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export function marketTopicParts(topic: string): string[] {
  return topic.split("|").map((part) => clean(part));
}

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return (result >>> 0).toString(16).padStart(8, "0");
}

export function marketScopeKey(input: {
  profile: BusinessProfile | null;
  publicTopic?: string;
  enabled: ReadonlySet<string>;
}): string {
  return hash(
    JSON.stringify([
      clean(input.profile?.products, 500),
      clean(input.profile?.audience, 500),
      clean(input.profile?.market, 200),
      clean(input.profile?.goals, 500),
      clean(input.publicTopic),
      [...input.enabled].sort().join(","),
    ]),
  );
}

/**
 * Build the smallest deterministic set of public questions for one workspace.
 * Goals only change the scope key; they are never part of an outbound query.
 */
export function buildMarketPlan(input: {
  profile: BusinessProfile | null;
  competitors: Pick<CompetitorRecord, "name" | "confirmed">[];
  enabled: ReadonlySet<string>;
  publicTopic?: string;
}): MarketPlan {
  const profile = input.profile;
  const publicTopic = clean(input.publicTopic);
  const products = clean(profile?.products, 500);
  const audience = clean(profile?.audience, 500);
  const market = clean(profile?.market, 200);
  const topicParts = marketTopicParts(publicTopic);
  const scopedTopic = topicParts.length === 3 || topicParts.length === 4;
  const [offer, buyers, area] = topicParts;
  const searchMarket = (scopedTopic ? area : "") || market;
  const thaiMarket = THAI_MARKET.test(searchMarket);
  const hasWeb = input.enabled.has("web");
  const hasGnews = input.enabled.has("gnews");
  const gaps: string[] = [];
  const questions: MarketQuestion[] = [];
  const seen = new Set<string>();

  const webOrThaiNews = (): MarketSource[] => {
    if (hasWeb) return ["web"];
    if (hasGnews && thaiMarket) return ["gnews"];
    return [];
  };

  const add = (
    kind: MarketQuestionKind,
    query: string,
    sources: MarketSource[],
    decision: MarketDecision,
    missingFact: MarketMissingFact,
  ) => {
    const normalized = clean(query).toLowerCase();
    if (!normalized || !sources.length || seen.has(normalized)) return;
    if (questions.length >= MARKET_MAX_QUESTIONS) return;
    seen.add(normalized);
    questions.push({
      id: `${kind}-${hash(normalized)}`,
      kind,
      query: normalized,
      sources,
      decision,
      missingFact,
    });
  };

  if (!products && !audience && !market && !publicTopic) {
    gaps.push("profile-incomplete");
  }
  if (!hasWeb && !hasGnews) gaps.push("no-source");
  if (hasGnews && !searchMarket) gaps.push("market-unknown");
  if (hasGnews && searchMarket && !thaiMarket) gaps.push("market-not-thai");

  const confirmed = input.competitors.filter((competitor) => competitor.confirmed);
  if (!confirmed.length) gaps.push("no-competitors");

  if (!products && !audience && !market && !publicTopic) {
    gaps.push("no-question");
    return {
      scopeKey: marketScopeKey({ profile, publicTopic, enabled: input.enabled }),
      questions: [],
      gaps,
    };
  }

  let discovery =
    (scopedTopic ? topicParts.slice(0, 3) : topicParts).filter(Boolean).join(" ") ||
    [products, audience, market].filter(Boolean).join(" ");
  if (scopedTopic && offer && buyers && area) {
    discovery = /[\u0e00-\u0e7f]/u.test(discovery)
      ? `ผู้ขายหรือผู้ให้บริการ ${offer} สำหรับ ${buyers} ใน${area}`
      : `Businesses offering ${offer} to ${buyers} in ${area}`;
  }
  add(
    "discovery",
    discovery,
    webOrThaiNews(),
    publicTopic ? "requested-topic" : "same-customers",
    "recent-offer",
  );

  const sector = [products, market].filter(Boolean).join(" ");
  add(
    "sector",
    sector,
    [
      ...(hasGnews && thaiMarket ? (["gnews"] as const) : []),
      ...(hasWeb ? (["web"] as const) : []),
    ],
    "market-direction",
    "dated-change",
  );

  for (const competitor of confirmed.slice(0, 2)) {
    add("competitor", competitor.name, webOrThaiNews(), "competitor-change", "competitor-change");
  }

  if (!questions.length) gaps.push("no-question");

  return {
    scopeKey: marketScopeKey({
      profile,
      publicTopic,
      enabled: input.enabled,
    }),
    questions,
    gaps,
  };
}
