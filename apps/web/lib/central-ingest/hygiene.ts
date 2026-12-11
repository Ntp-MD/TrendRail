/**
 * Deterministic signal hygiene filter for Central RAG ingestion.
 *
 * Pure, local-only classification (no network, no LLM): authority-lane
 * signals always pass, anything carrying business / marketing / tech terms
 * always passes, and the remaining sports match-up, lottery/gambling, and
 * pure-horoscope noise is rejected before ingestion, consensus promotion,
 * or the wildcard Google Trends pulse ever sees it.
 */

export type SignalHygieneInput = {
  title: string;
  summary?: string | null;
  lane?: string | null;
  sourceKey?: string | null;
};

export type SignalHygieneReason =
  | "ok"
  | "authority_lane"
  | "business_override"
  | "sports_noise"
  | "lottery_gambling_noise"
  | "horoscope_noise";

export type SignalHygieneResult = {
  keep: boolean;
  reason: SignalHygieneReason;
};

const BUSINESS_TERMS: readonly string[] = [
  "การตลาด",
  "ตลาด",
  "ธุรกิจ",
  "แบรนด์",
  "ยอดขาย",
  "เศรษฐกิจ",
  "หุ้น",
  "ลงทุน",
  "ผู้บริโภค",
  "อีคอมเมิร์ซ",
  "แคมเปญ",
  "โฆษณา",
  "ค้าปลีก",
  "สปอนเซอร์",
  "marketing",
  "brand",
  "business",
  "revenue",
  "economy",
  "ecommerce",
  "retail",
  "consumer",
  "campaign",
  "sponsor",
  "sponsorship",
  "startup",
  "saas",
  "fintech",
];

const SPORTS_TEAMS: readonly string[] = [
  "warriors",
  "nuggets",
  "lakers",
  "jazz",
  "celtics",
  "knicks",
  "heat",
  "bulls",
  "bucks",
  "suns",
  "mavericks",
  "clippers",
  "spurs",
  "arsenal",
  "chelsea",
  "liverpool",
  "man city",
  "man united",
  "man utd",
  "tottenham",
  "real madrid",
  "barcelona",
  "bayern",
  "psg",
  "inter milan",
  "ac milan",
  "juventus",
  "dortmund",
];

/**
 * Teams whose names are unambiguous on their own. The remaining listed
 * teams (`heat`, `jazz`, `bulls`, `bucks`, `suns`) only count when a known
 * team sits on both sides of the matchup separator.
 */
const STRONG_SPORTS_TEAMS: readonly string[] = [
  "warriors",
  "nuggets",
  "lakers",
  "celtics",
  "knicks",
  "mavericks",
  "clippers",
  "spurs",
  "arsenal",
  "chelsea",
  "liverpool",
  "man city",
  "man united",
  "man utd",
  "tottenham",
  "real madrid",
  "barcelona",
  "bayern",
  "psg",
  "inter milan",
  "ac milan",
  "juventus",
  "dortmund",
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function teamPattern(teams: readonly string[]): string {
  const sorted = [...teams].sort((a, b) => b.length - a.length).map(escapeRegExp);
  return `(?:${sorted.join("|")})`;
}

const TEAM_PATTERN = teamPattern(SPORTS_TEAMS);
const STRONG_TEAM_PATTERN = teamPattern(STRONG_SPORTS_TEAMS);
const VS_SEPARATOR = String.raw`(?:vs\.?|v)`;

const KNOWN_TEAM_MATCHUP = new RegExp(
  String.raw`\b${TEAM_PATTERN}\b[^\n]{0,40}?\b${VS_SEPARATOR}\b[^\n]{0,40}?\b${TEAM_PATTERN}\b`,
  "i",
);

const STRONG_TEAM_MATCHUP = new RegExp(
  String.raw`(?:\b${STRONG_TEAM_PATTERN}\b\s+${VS_SEPARATOR}(?:\s|$)|(?:^|\s)\S+\s+${VS_SEPARATOR}\s+\b${STRONG_TEAM_PATTERN}\b)`,
  "i",
);

const SPORTS_TERMS: readonly string[] = [
  "วอร์ริเออส์ พบ",
  "นักเก็ตส์",
  "เลเกอร์ส",
  "ลิเวอร์พูล พบ",
  "แมนยู พบ",
  "อาร์เซนอล พบ",
  "เชลซี พบ",
  "ผลบอล",
  "ตารางบอล",
  "ดูบอลสด",
  "วิเคราะห์บอล",
  "พรีเมียร์ลีก",
  "ยูฟ่า",
  "แชมเปี้ยนส์ลีก",
  "ไทยลีก",
  "วอลเลย์บอล",
  "มวยไทย",
  "แบดมินตัน",
  "motogp",
  "premier league",
  "champions league",
  "la liga",
  "serie a",
  "bundesliga",
];

const LOTTERY_GAMBLING_TERMS: readonly string[] = [
  "หวย",
  "เลขเด็ด",
  "ตรวจหวย",
  "สลากกินแบ่ง",
  "หวยลาว",
  "หวยฮานอย",
  "ผลหวย",
  "แทงบอล",
  "บาคาร่า",
  "สล็อต",
  "เว็บพนัน",
  "lottery results",
];

const HOROSCOPE_TERMS: readonly string[] = ["ดูดวงรายวัน", "ดวงรายวัน", "เลขมงคล", "ทำนายฝัน"];

function containsAny(text: string, terms: readonly string[]): boolean {
  return terms.some((term) => text.includes(term));
}

function isFastOrTrendsLane(input: SignalHygieneInput): boolean {
  const lane = (input.lane ?? "").trim().toLowerCase();
  const sourceKey = (input.sourceKey ?? "").trim().toLowerCase();
  return lane === "fast" || lane === "google_trends" || sourceKey.includes("google_trends");
}

/**
 * Short `A vs B` / `A v B` titles are match-up searches in the fast lane
 * and on Google Trends, where wildcard terms carry no article context.
 * The word count is taken from the title alone so a traffic suffix in the
 * summary cannot push a two-team title over the limit.
 */
function isShortGenericMatchup(title: string, input: SignalHygieneInput): boolean {
  if (!isFastOrTrendsLane(input)) return false;
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  return /\S+\s+(?:vs\.?|v)\s+\S+/i.test(title);
}

/** Classify one signal title/summary against the off-topic noise rules. */
export function classifySignalHygiene(input: SignalHygieneInput): SignalHygieneResult {
  const lane = (input?.lane ?? "").trim().toLowerCase();
  if (lane === "authority") return { keep: true, reason: "authority_lane" };

  const title = typeof input?.title === "string" ? input.title : "";
  const summary = typeof input?.summary === "string" ? input.summary : "";
  const text = `${title} ${summary}`.toLowerCase();

  const hasBusinessOverride = containsAny(text, BUSINESS_TERMS) || /\bai\b/.test(text);
  if (hasBusinessOverride) return { keep: true, reason: "business_override" };

  const hasSportsNoise =
    containsAny(text, SPORTS_TERMS) ||
    /\b(?:nba|nfl|ufc)\b/.test(text) ||
    KNOWN_TEAM_MATCHUP.test(text) ||
    STRONG_TEAM_MATCHUP.test(text) ||
    isShortGenericMatchup(title, input);
  if (hasSportsNoise) return { keep: false, reason: "sports_noise" };

  if (containsAny(text, LOTTERY_GAMBLING_TERMS)) {
    return { keep: false, reason: "lottery_gambling_noise" };
  }

  if (containsAny(text, HOROSCOPE_TERMS)) {
    return { keep: false, reason: "horoscope_noise" };
  }

  return { keep: true, reason: "ok" };
}

/** True when the signal is off-topic noise that must never be ingested or promoted. */
export function isOffTopicNoiseSignal(input: SignalHygieneInput): boolean {
  return !classifySignalHygiene(input).keep;
}
