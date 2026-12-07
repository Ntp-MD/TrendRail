/**
 * Browser-safe Raily-First Model A contracts: Persona boundary, Live Brief,
 * Workspace To-do, Auth Quick Links, Structured JSON Write Tool envelopes,
 * Cron activity window, and split AI quota constants.
 *
 * Pure module: NO `server-only`, Supabase, Node, or Next.js imports.
 */

import {
  assertNoSecretsInPayload,
  type BusinessProfile,
  PERSONA_AUTH_CHANNEL_KINDS,
  type PersonaAuthChannel,
  type PersonaAuthChannelKind,
  type PersonaStatus,
  parseCompetitorListText,
} from "@/lib/ai/contracts";

export type { PersonaAuthChannel, PersonaAuthChannelKind, PersonaStatus };
export { PERSONA_AUTH_CHANNEL_KINDS };

export type PublicPersonaContext = {
  businessName: string;
  products: string;
  audience: string;
  market: string;
  valueProposition: string;
  competitors: string[];
  watchTopics: string[];
  websiteUrl: string | null;
  /** Hard negative filters (max 20); matching signals never reach the brief. */
  excludedTopics: string[];
};

export type PersonaReadiness = "missing" | "legacy_incomplete" | "ready";

const PRIVATE_BUSINESS_TERM_RE =
  /\b(?:revenue|margin|unit[ _-]?cost|profit|cogs|salary|payroll)\b|ต้นทุน|กำไรสุทธิ|ยอดขายภายใน|เงินเดือน/i;

function isSafePublicText(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (!assertNoSecretsInPayload(trimmed).ok) return false;
  return !PRIVATE_BUSINESS_TERM_RE.test(trimmed);
}

const RESIDUAL_HTML_TAG_RE =
  /<\/?(?:br|b|strong|i|em|u|p|div|span|ul|ol|li|h[1-6])\b[^>]*>/gi;
const HTML_ENTITY_RE = /&(?:nbsp|amp|lt|gt|quot|apos|#39|#\d{1,7}|#x[0-9a-f]{1,6});/gi;

function decodeHtmlEntity(entity: string): string {
  const body = entity.slice(1, -1).toLowerCase();
  switch (body) {
    case "nbsp":
      return " ";
    case "amp":
      return "&";
    case "lt":
      return "<";
    case "gt":
      return ">";
    case "quot":
      return '"';
    case "apos":
    case "#39":
      return "'";
    default: {
      const isHex = body.startsWith("#x");
      const code = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isSafeInteger(code) || code < 1 || code > 0x10ffff) return entity;
      try {
        return String.fromCodePoint(code);
      } catch {
        return entity;
      }
    }
  }
}

/** Decode common HTML entities, strip simple residual tags, and normalize whitespace. */
export function decodeHtmlText(raw: string): string {
  if (typeof raw !== "string" || !raw) return "";
  return raw
    .replace(RESIDUAL_HTML_TAG_RE, " ")
    .replace(HTML_ENTITY_RE, (entity) => decodeHtmlEntity(entity))
    .replace(RESIDUAL_HTML_TAG_RE, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Decode text and truncate at the last word boundary near the cap, appending an ellipsis. */
export function cleanTruncate(text: string, maxLen: number): string {
  const clean = decodeHtmlText(text);
  const limit = Math.max(1, Math.floor(maxLen));
  if (clean.length <= limit) return clean;
  const hardCut = clean.slice(0, limit);
  const lastSpace = hardCut.lastIndexOf(" ");
  const cut = lastSpace >= Math.ceil(limit * 0.6) ? hardCut.slice(0, lastSpace) : hardCut;
  return `${cut.trimEnd()}…`;
}

/** Validate URLs for Quick Links and public persona fields (http/https, no embedded credentials). */
export function isSafeQuickLinkUrl(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/** Strip internal/private notes and credential patterns before building public search context. */
export function extractPublicPersonaContext(
  profile: BusinessProfile | null,
  competitorNames: string[] = [],
): PublicPersonaContext | null {
  if (!profile) return null;
  const cleanField = (value: string | null | undefined): string => {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    return isSafePublicText(trimmed) ? trimmed : "";
  };
  const dedupeTerms = (items: string[]): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const clean = item.trim().slice(0, 120);
      if (!isSafePublicText(clean)) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  };

  const competitors = dedupeTerms([
    ...parseCompetitorListText(profile.competitors ?? ""),
    ...competitorNames,
  ]);
  const watchTopics = dedupeTerms(profile.watch_topics ?? []);
  const excludedTopics = dedupeTerms(profile.excluded_topics ?? []).slice(0, 20);
  const websiteUrl =
    profile.website_url && isSafeQuickLinkUrl(profile.website_url)
      ? profile.website_url.trim()
      : null;

  const context: PublicPersonaContext = {
    businessName: cleanField(profile.business_name),
    products: cleanField(profile.products),
    audience: cleanField(profile.audience),
    market: cleanField(profile.market),
    valueProposition: cleanField(profile.value_proposition),
    competitors,
    watchTopics,
    websiteUrl,
    excludedTopics,
  };

  const hasAny =
    Boolean(context.businessName) ||
    Boolean(context.products) ||
    Boolean(context.audience) ||
    Boolean(context.market) ||
    Boolean(context.valueProposition) ||
    context.competitors.length > 0 ||
    context.watchTopics.length > 0 ||
    Boolean(context.websiteUrl);

  return hasAny ? context : null;
}

/** Minimal shape the negative-filter gate reads; keeps contracts free of monitor imports. */
export type FilterableSignal = {
  title: string;
  summary: string;
  url: string;
};

function normalizeFilterText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Hard negative gate: drop signals matching any excluded term, with a factual reason each. */
export function applyNegativeFilters<T extends FilterableSignal>(
  signals: T[],
  excludedTopics: string[] = [],
): { kept: T[]; filtered: Array<{ signal: T; reason: string }> } {
  const terms = excludedTopics
    .map((term) => normalizeFilterText(term))
    .filter((term) => term.length > 0)
    .slice(0, 20);
  if (terms.length === 0) return { kept: [...signals], filtered: [] };
  const kept: T[] = [];
  const filtered: Array<{ signal: T; reason: string }> = [];
  for (const signal of signals) {
    const haystack = normalizeFilterText(`${signal.title} ${signal.summary} ${signal.url}`);
    const hit = terms.find((term) => haystack.includes(term));
    if (hit) filtered.push({ signal, reason: `matches excluded term "${hit}"` });
    else kept.push(signal);
  }
  return { kept, filtered };
}

const RANK_STOPWORDS = new Set([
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
  "และ",
  "หรือ",
  "ของ",
  "ใน",
  "บน",
  "ถึง",
  "จาก",
  "กับ",
  "โดย",
  "นี้",
  "นั้น",
  "ทั้ง",
]);

function rankTerms(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[\s,;|/()[\]{}"':]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !RANK_STOPWORDS.has(t));
}

function countHits(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return count;
    count++;
    from = at + needle.length;
  }
}

/**
 * Deterministic persona relevance scoring (no embeddings). Competitor names
 * weigh most, then watched topics, then persona vocabulary. Multi-word terms
 * score extra when matched whole, so "social listening" beats stray "social".
 * Competitor-category signals get a 1.5x multiplier: a rival's move is more
 * decision-relevant than generic market buzz with the same word overlap.
 * Never drops signals — it orders them and reports what matched.
 */
export type RelevanceTier = "high" | "medium" | "low";

export function scorePersonaRelevance<T extends FilterableSignal>(
  signal: T,
  persona: Pick<
    PublicPersonaContext,
    "competitors" | "watchTopics" | "products" | "audience" | "market"
  > & { category?: string },
): { score: number; tier: RelevanceTier; matched: string[] } {
  const phrase = (term: string): boolean => term.trim().includes(" ");
  const expand = (terms: string[]): Array<{ text: string; factor: number; raw: string }> =>
    terms.flatMap((raw) => {
      const whole = raw.normalize("NFKC").toLowerCase().trim();
      if (whole.length < 2) return [];
      const parts = phrase(whole)
        ? rankTerms(whole).map((part) => ({ text: part, factor: 0.5, raw: raw.trim() }))
        : [];
      return [{ text: whole, factor: 1, raw: raw.trim() }, ...parts];
    });
  const matched: string[] = [];
  let score = 0;
  const scoreTerms = (terms: string[], titleWeight: number, bodyWeight: number): void => {
    const title = signal.title.normalize("NFKC").toLowerCase();
    const body = `${signal.title} ${signal.summary} ${signal.url}`.normalize("NFKC").toLowerCase();
    for (const { text: term, factor, raw } of expand(terms)) {
      const hits = countHits(title, term) * titleWeight + countHits(body, term) * bodyWeight;
      if (hits <= 0) continue;
      matched.push(raw);
      score += (phrase(term) ? hits * 2 : hits) * factor;
    }
  };
  scoreTerms(persona.competitors, 6, 3);
  scoreTerms(persona.watchTopics, 4, 2);
  scoreTerms(rankTerms(`${persona.products} ${persona.audience} ${persona.market}`), 2, 1);
  if (persona.category === "competitor") score *= 1.5;
  const tier: RelevanceTier = score >= 10 ? "high" : score > 0 ? "medium" : "low";
  return { score, tier, matched: [...new Set(matched)] };
}

export function rankSignalsByPersona<T extends FilterableSignal>(
  signals: T[],
  persona: Pick<
    PublicPersonaContext,
    "competitors" | "watchTopics" | "products" | "audience" | "market"
  >,
): T[] {
  const scored = signals.map((signal, index) => {
    const category =
      signal && typeof signal === "object" && "category" in signal
        ? String((signal as { category?: unknown }).category)
        : undefined;
    return {
      signal,
      score: scorePersonaRelevance(signal, { ...persona, category }).score,
      index,
    };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((entry) => entry.signal);
}
/** Determine whether a workspace still needs Raily onboarding or legacy Persona completion. */
export function assessPersonaReadiness(profile: BusinessProfile | null): PersonaReadiness {
  if (!profile) return "missing";
  if (profile.persona_status === "confirmed") return "ready";
  if (
    typeof profile.onboarding_completed_at === "string" &&
    profile.onboarding_completed_at.trim().length > 0 &&
    profile.products.trim().length > 0 &&
    profile.audience.trim().length > 0
  ) {
    return "ready";
  }
  return "legacy_incomplete";
}

export const BRIEF_ORIGINS = ["cron", "onboarding", "manual", "fallback"] as const;
export type BriefOrigin = (typeof BRIEF_ORIGINS)[number];

export type BriefHeroHighlight = {
  headline: string;
  summary: string;
  signalKind: "opportunity" | "competitor" | "trend";
  sourceLabel?: string;
  sourceUrl?: string;
  observedAt?: string;
  followUpPrompt: string;
};

export type BriefTrendPoint = {
  label: string;
  marketSignals: number;
  competitorSignals: number;
};

export type BriefNewsHighlight = {
  deltaTag?: "NEW" | "UPDATED";
  id: string;
  title: string;
  summary: string;
  category: "competitor" | "market";
  sourceLabel: string;
  url: string;
  publishedAt?: string;
};

export type BriefSuggestion = {
  id: string;
  title: string;
  rationale: string;
  horizon: "now" | "this_week" | "watch";
  relatedUrls?: string[];
};

export const MONITOR_SOURCES = ["Google News", "YouTube"] as const;
export type MonitorSource = (typeof MONITOR_SOURCES)[number];
export type SourceCheck =
  | "ok_with_items"
  | "ok_empty"
  | "degraded_partial"
  | "blocked_or_error"
  | "skipped_unconfigured";
export type ScanReceipt = {
  runMode?: "baseline" | "delta";
  previouslyCovered?: number;
  /** Signals dropped by the persona negative gate (with reasons kept in snapshot evidenceGaps). */
  filteredOut?: number;
  sources: Record<MonitorSource, SourceCheck>;
  kept: number;
};

/** One unverifiable or blocked source, for the scan receipt drawer. */
export type EvidenceGap = {
  source: string;
  reason: string;
};

function isEvidenceGap(value: unknown): value is EvidenceGap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return nonEmpty(r.source) && nonEmpty(r.reason);
}

export function isScanReceipt(value: unknown): value is ScanReceipt {
  if (!value || typeof value !== "object") return false;
  const { sources, kept, runMode, previouslyCovered, filteredOut } = value as Partial<ScanReceipt>;
  const statuses: SourceCheck[] = [
    "ok_with_items",
    "ok_empty",
    "degraded_partial",
    "blocked_or_error",
    "skipped_unconfigured",
  ];
  return (
    (runMode === undefined || runMode === "baseline" || runMode === "delta") &&
    (previouslyCovered === undefined ||
      (Number.isSafeInteger(previouslyCovered) && previouslyCovered >= 0)) &&
    (filteredOut === undefined || (Number.isSafeInteger(filteredOut) && filteredOut >= 0)) &&
    typeof kept === "number" &&
    Number.isSafeInteger(kept) &&
    kept >= 0 &&
    !!sources &&
    MONITOR_SOURCES.every((source) => statuses.includes(sources[source]))
  );
}

export type BriefSnapshot = {
  scanReceipt?: ScanReceipt;
  /** Blocked/degraded sources and rejected items, for the receipt drawer. */
  evidenceGaps?: EvidenceGap[];
  id?: string;
  briefDate: string;
  origin: BriefOrigin;
  heroHighlight: BriefHeroHighlight;
  trendSeries: BriefTrendPoint[];
  newsHighlights: BriefNewsHighlight[];
  suggestions: BriefSuggestion[];
  generatedAt: string;
};

function nonEmpty(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export function isBriefSnapshot(value: unknown): value is BriefSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  if (!nonEmpty(r.briefDate) || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(r.briefDate)) return false;
  if (typeof r.origin !== "string" || !(BRIEF_ORIGINS as readonly string[]).includes(r.origin)) {
    return false;
  }
  if (!nonEmpty(r.generatedAt)) return false;
  if (!r.heroHighlight || typeof r.heroHighlight !== "object" || Array.isArray(r.heroHighlight)) {
    return false;
  }
  const hero = r.heroHighlight as Record<string, unknown>;
  if (
    hero.sourceUrl !== undefined &&
    (!nonEmpty(hero.sourceUrl) || !isSafeQuickLinkUrl(hero.sourceUrl))
  )
    return false;
  if (r.scanReceipt !== undefined && !isScanReceipt(r.scanReceipt)) return false;
  if (
    r.evidenceGaps !== undefined &&
    (!Array.isArray(r.evidenceGaps) || !r.evidenceGaps.every(isEvidenceGap))
  )
    return false;
  if (
    !nonEmpty(hero.headline) ||
    !nonEmpty(hero.summary) ||
    !["opportunity", "competitor", "trend"].includes(String(hero.signalKind)) ||
    !nonEmpty(hero.followUpPrompt)
  ) {
    return false;
  }
  if (
    !Array.isArray(r.trendSeries) ||
    !Array.isArray(r.newsHighlights) ||
    !Array.isArray(r.suggestions)
  ) {
    return false;
  }
  for (const pt of r.trendSeries) {
    if (!pt || typeof pt !== "object") return false;
    const p = pt as Record<string, unknown>;
    if (
      !nonEmpty(p.label) ||
      typeof p.marketSignals !== "number" ||
      !Number.isFinite(p.marketSignals) ||
      typeof p.competitorSignals !== "number" ||
      !Number.isFinite(p.competitorSignals)
    ) {
      return false;
    }
  }
  for (const item of r.newsHighlights) {
    if (!item || typeof item !== "object") return false;
    const n = item as Record<string, unknown>;
    if (
      !nonEmpty(n.id) ||
      !nonEmpty(n.title) ||
      !nonEmpty(n.summary) ||
      !["competitor", "market"].includes(String(n.category)) ||
      !nonEmpty(n.sourceLabel) ||
      !nonEmpty(n.url) ||
      !isSafeQuickLinkUrl(n.url)
    ) {
      return false;
    }
  }
  for (const sug of r.suggestions) {
    if (!sug || typeof sug !== "object") return false;
    const s = sug as Record<string, unknown>;
    if (
      s.relatedUrls !== undefined &&
      (!Array.isArray(s.relatedUrls) ||
        !s.relatedUrls.every((url) => nonEmpty(url) && isSafeQuickLinkUrl(url)))
    )
      return false;
    if (
      !nonEmpty(s.id) ||
      !nonEmpty(s.title) ||
      !nonEmpty(s.rationale) ||
      !["now", "this_week", "watch"].includes(String(s.horizon))
    ) {
      return false;
    }
  }
  return true;
}

export const TODO_PRIORITIES = ["high", "medium", "low"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export const TODO_STATUSES = ["pending", "done", "dismissed"] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const TODO_SOURCE_KINDS = ["raily", "cron", "suggestion", "user"] as const;
export type TodoSourceKind = (typeof TODO_SOURCE_KINDS)[number];

export type WorkspaceTodo = {
  id: string;
  briefId?: string | null;
  title: string;
  rationale: string;
  priority: TodoPriority;
  status: TodoStatus;
  sourceKind: TodoSourceKind;
  evidenceUrls: string[];
  feedbackNote: string;
  idempotencyKey?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
};

export function isWorkspaceTodo(value: unknown): value is WorkspaceTodo {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    nonEmpty(r.id) &&
    nonEmpty(r.title) &&
    typeof r.rationale === "string" &&
    (TODO_PRIORITIES as readonly string[]).includes(String(r.priority)) &&
    (TODO_STATUSES as readonly string[]).includes(String(r.status)) &&
    (TODO_SOURCE_KINDS as readonly string[]).includes(String(r.sourceKind)) &&
    Array.isArray(r.evidenceUrls) &&
    r.evidenceUrls.every((u) => typeof u === "string" && isSafeQuickLinkUrl(u)) &&
    typeof r.feedbackNote === "string" &&
    nonEmpty(r.createdAt) &&
    nonEmpty(r.updatedAt)
  );
}

export type RailQuickLinkCard = {
  id: string;
  channelKind: PersonaAuthChannelKind;
  labelTh: string;
  labelEn: string;
  reasonTh: string;
  reasonEn: string;
  url: string;
  requiresAuth: boolean;
};

type QuickLinkTemplate = {
  labelTh: string;
  labelEn: string;
  defaultReasonTh: string;
  defaultReasonEn: string;
  requiresAuth: boolean;
  buildUrl: (query: string, customUrl?: string) => string | null;
};

const QUICK_LINK_TEMPLATES: Record<PersonaAuthChannelKind, QuickLinkTemplate> = {
  meta_ads: {
    labelTh: "เปิด Meta Ad Library",
    labelEn: "Open Meta Ad Library",
    defaultReasonTh: "ดูโฆษณาที่คู่แข่งกำลังยิงอยู่บน Facebook / IG (ต้องเปิดดูบนเว็บ Meta)",
    defaultReasonEn: "Inspect live competitor ads directly in Meta Ad Library.",
    requiresAuth: true,
    buildUrl: (q, custom) =>
      custom && isSafeQuickLinkUrl(custom)
        ? custom.trim()
        : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=TH${q ? `&q=${encodeURIComponent(q)}` : ""}`,
  },
  tiktok_ads: {
    labelTh: "เปิด TikTok Creative Center",
    labelEn: "Open TikTok Creative Center",
    defaultReasonTh: "ดูแอดและเทรนด์คลิป TikTok ที่ต้องเปิดผ่านหน้าเว็บ TikTok โดยตรง",
    defaultReasonEn: "Browse trending TikTok ads directly in TikTok Creative Center.",
    requiresAuth: true,
    buildUrl: (_q, custom) =>
      custom && isSafeQuickLinkUrl(custom)
        ? custom.trim()
        : "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en",
  },
  tiktok_account: {
    labelTh: "เปิดบัญชี TikTok",
    labelEn: "Open TikTok profile",
    defaultReasonTh: "ช่องทาง TikTok ต้องล็อกอินหรือเปิดดูคอนเทนต์บนแพลตฟอร์มโดยตรง",
    defaultReasonEn: "Open TikTok directly to inspect protected posts or account metrics.",
    requiresAuth: true,
    buildUrl: (q, custom) =>
      custom && isSafeQuickLinkUrl(custom)
        ? custom.trim()
        : `https://www.tiktok.com/search?q=${encodeURIComponent(q || "trend")}`,
  },
  facebook_page: {
    labelTh: "เปิดเพจ / กลุ่ม Facebook",
    labelEn: "Open Facebook Page",
    defaultReasonTh: "โพสต์เพจหรือกลุ่มปิดต้องล็อกอินบัญชี Facebook เพื่อดูรายละเอียดล่าสุด",
    defaultReasonEn: "Sign in to Facebook to inspect page posts or closed group threads.",
    requiresAuth: true,
    buildUrl: (q, custom) =>
      custom && isSafeQuickLinkUrl(custom)
        ? custom.trim()
        : `https://www.facebook.com/search/top/?q=${encodeURIComponent(q || "")}`,
  },
  instagram: {
    labelTh: "เปิด Instagram",
    labelEn: "Open Instagram",
    defaultReasonTh: "ข้อมูลบน Instagram ต้องเปิดดูหลังล็อกอินในแอปหรือเบราว์เซอร์ของคุณ",
    defaultReasonEn: "Instagram content requires signing in on your own browser session.",
    requiresAuth: true,
    buildUrl: (q, custom) =>
      custom && isSafeQuickLinkUrl(custom)
        ? custom.trim()
        : `https://www.instagram.com/explore/tags/${encodeURIComponent((q || "business").replace(/\s+/g, ""))}`,
  },
  line_oa: {
    labelTh: "เปิดหลังบ้าน LINE OA",
    labelEn: "Open LINE OA Manager",
    defaultReasonTh: "สถิติแชตและบรอดแคสต์อยู่ในบัญชี LINE Official Account ของคุณ",
    defaultReasonEn: "Chat and broadcast metrics stay inside your private LINE OA Manager.",
    requiresAuth: true,
    buildUrl: (_q, custom) =>
      custom && isSafeQuickLinkUrl(custom) ? custom.trim() : "https://manager.line.biz/",
  },
  analytics: {
    labelTh: "เปิดหลังบ้าน Analytics / Ads",
    labelEn: "Open Analytics / Ads Console",
    defaultReasonTh: "ตัวเลขยอดขายและแคมเปญจริงต้องดูจากหลังบ้านที่ล็อกอินบัญชีร้านของคุณ",
    defaultReasonEn: "Check actual store revenue and ad conversions in your authenticated console.",
    requiresAuth: true,
    buildUrl: (_q, custom) =>
      custom && isSafeQuickLinkUrl(custom) ? custom.trim() : "https://analytics.google.com/",
  },
  marketplace: {
    labelTh: "เปิดหน้าร้าน Marketplace",
    labelEn: "Open Marketplace Page",
    defaultReasonTh: "ราคาและสต็อกบางร้านบนมาร์เก็ตเพลสต้องดูบนหน้าเว็บหรือหลังบ้านผู้ขาย",
    defaultReasonEn:
      "Inspect live marketplace pricing and seller details directly on the platform.",
    requiresAuth: true,
    buildUrl: (_q, custom) => (custom && isSafeQuickLinkUrl(custom) ? custom.trim() : null),
  },
  other: {
    labelTh: "เปิดช่องทางอ้างอิงเพิ่มเติม",
    labelEn: "Open external channel",
    defaultReasonTh: "ช่องทางนี้ต้องเปิดดูหรือยืนยันตัวตนเพิ่มบนเว็บต้นทาง",
    defaultReasonEn: "Open the external link directly to inspect gated or live details.",
    requiresAuth: true,
    buildUrl: (_q, custom) => (custom && isSafeQuickLinkUrl(custom) ? custom.trim() : null),
  },
};

/** Build a deterministic, URL-validated Quick Link Card for Auth/Playwright-gated sources. */
export function buildAuthQuickLink(input: {
  channelKind: PersonaAuthChannelKind;
  query?: string;
  url?: string;
  reasonTh?: string;
  reasonEn?: string;
}): RailQuickLinkCard | null {
  const template = QUICK_LINK_TEMPLATES[input.channelKind];
  if (!template) return null;
  const query = typeof input.query === "string" ? input.query.trim().slice(0, 120) : "";
  const url = template.buildUrl(query, input.url);
  if (!url || !isSafeQuickLinkUrl(url)) return null;
  return {
    id: `qlink:${input.channelKind}:${
      query
        ? query
            .toLowerCase()
            .replace(/[^a-z0-9\u0E00-\u0E7F]+/gi, "-")
            .slice(0, 32)
        : "default"
    }`,
    channelKind: input.channelKind,
    labelTh: query ? `${template.labelTh}: ${query}` : template.labelTh,
    labelEn: query ? `${template.labelEn}: ${query}` : template.labelEn,
    reasonTh: input.reasonTh?.trim() || template.defaultReasonTh,
    reasonEn: input.reasonEn?.trim() || template.defaultReasonEn,
    url,
    requiresAuth: template.requiresAuth,
  };
}

export const RAIL_WRITE_ENVELOPE_VERSION = "raily-write-v1" as const;

export const RAIL_WRITE_ACTIONS = [
  "upsert_business_persona",
  "add_competitor",
  "create_todo",
  "update_todo_status",
  "trigger_initial_monitor",
  "save_brief_note",
] as const;
export type RailWriteActionName = (typeof RAIL_WRITE_ACTIONS)[number];

export type RailWriteActionEnvelope = {
  version: typeof RAIL_WRITE_ENVELOPE_VERSION;
  idempotencyKey: string;
  action: RailWriteActionName;
  payload: Record<string, unknown>;
  requiresConfirmation?: boolean;
};

export type RailWriteParseErrorCode =
  | "invalid_json"
  | "invalid_version"
  | "missing_idempotency_key"
  | "unknown_action"
  | "secret_rejected"
  | "invalid_payload";

export type RailWriteParseResult =
  | { ok: true; envelope: RailWriteActionEnvelope }
  | { ok: false; code: RailWriteParseErrorCode; detail: string };

const PERSONA_WRITE_KEYS = [
  "business_name",
  "products",
  "audience",
  "goals",
  "market",
  "competitors",
  "tone",
  "website_url",
  "value_proposition",
  "watch_topics",
  "auth_channels",
  "internal_notes",
  "persona_status",
] as const;

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function validateActionPayload(
  action: RailWriteActionName,
  payload: Record<string, unknown>,
): string | null {
  switch (action) {
    case "upsert_business_persona": {
      const hasContent = PERSONA_WRITE_KEYS.some((key) => {
        const val = payload[key];
        if (typeof val === "string") return val.trim().length > 0;
        if (Array.isArray(val)) return val.length > 0;
        return false;
      });
      return hasContent
        ? null
        : "upsert_business_persona requires at least one non-empty persona field";
    }
    case "add_competitor":
      return nonEmpty(payload.name) && payload.name.trim().length <= 120
        ? null
        : "add_competitor requires non-empty name (<= 120 chars)";
    case "create_todo": {
      if (!nonEmpty(payload.title) || payload.title.trim().length > 240) {
        return "create_todo requires non-empty title (<= 240 chars)";
      }
      if (
        payload.priority !== undefined &&
        !(TODO_PRIORITIES as readonly string[]).includes(String(payload.priority))
      ) {
        return "create_todo priority must be high, medium, or low";
      }
      if (
        payload.evidenceUrls !== undefined &&
        (!Array.isArray(payload.evidenceUrls) ||
          !payload.evidenceUrls.every((u) => typeof u === "string" && isSafeQuickLinkUrl(u)))
      ) {
        return "create_todo evidenceUrls must contain valid http/https URLs";
      }
      return null;
    }
    case "update_todo_status":
      if (!nonEmpty(payload.todoId)) return "update_todo_status requires todoId";
      if (!(TODO_STATUSES as readonly string[]).includes(String(payload.status))) {
        return "update_todo_status requires status pending, done, or dismissed";
      }
      return null;
    case "trigger_initial_monitor":
      if (
        payload.topics !== undefined &&
        (!Array.isArray(payload.topics) || !payload.topics.every((t) => typeof t === "string"))
      ) {
        return "trigger_initial_monitor topics must be an array of strings";
      }
      return null;
    case "save_brief_note":
      return nonEmpty(payload.note) ? null : "save_brief_note requires non-empty note";
  }
}

/** Parse and strictly validate a Structured JSON Write Tool envelope from an LLM or client action. */
export function parseRailWriteEnvelope(raw: unknown): RailWriteParseResult {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(stripJsonFence(raw));
    } catch {
      return { ok: false, code: "invalid_json", detail: "Envelope is not valid JSON" };
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, code: "invalid_json", detail: "Envelope must be a JSON object" };
  }

  const rec = parsed as Record<string, unknown>;
  if (rec.version !== RAIL_WRITE_ENVELOPE_VERSION) {
    return {
      ok: false,
      code: "invalid_version",
      detail: `Expected version ${RAIL_WRITE_ENVELOPE_VERSION}`,
    };
  }
  if (!nonEmpty(rec.idempotencyKey) || rec.idempotencyKey.trim().length > 128) {
    return {
      ok: false,
      code: "missing_idempotency_key",
      detail: "idempotencyKey must be a non-empty string (<= 128 chars)",
    };
  }
  if (
    typeof rec.action !== "string" ||
    !(RAIL_WRITE_ACTIONS as readonly string[]).includes(rec.action)
  ) {
    return {
      ok: false,
      code: "unknown_action",
      detail: "Action is not in RAIL_WRITE_ACTIONS",
    };
  }
  if (!rec.payload || typeof rec.payload !== "object" || Array.isArray(rec.payload)) {
    return { ok: false, code: "invalid_payload", detail: "payload must be an object" };
  }

  const secretCheck = assertNoSecretsInPayload(rec.payload);
  if (!secretCheck.ok) {
    return {
      ok: false,
      code: "secret_rejected",
      detail: `Secret rejected: ${secretCheck.key}`,
    };
  }

  const action = rec.action as RailWriteActionName;
  const payload = rec.payload as Record<string, unknown>;
  const payloadError = validateActionPayload(action, payload);
  if (payloadError) {
    return { ok: false, code: "invalid_payload", detail: payloadError };
  }

  return {
    ok: true,
    envelope: {
      version: RAIL_WRITE_ENVELOPE_VERSION,
      idempotencyKey: rec.idempotencyKey.trim(),
      action,
      payload,
      ...(typeof rec.requiresConfirmation === "boolean"
        ? { requiresConfirmation: rec.requiresConfirmation }
        : {}),
    },
  };
}

export type PersistedRailMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload?: {
    quickLinks?: RailQuickLinkCard[];
    writeAction?: { action: RailWriteActionName; ok: boolean };
    toolRuns?: import("@/lib/rail/contracts").RailPlatformToolRun[];
    [k: string]: unknown;
  };
  createdAt: string;
};

export const ACTIVE_CRON_WINDOW_DAYS = 14;
export const MIN_CRON_WINDOW_DAYS = 7;
export const MAX_CRON_WINDOW_DAYS = 30;

/** Determine whether a workspace was active recently enough for automated Daily Cron runs. */
export function isWorkspaceActiveForCron(
  lastActiveAt: string | Date | null | undefined,
  now: Date = new Date(),
  windowDays: number = ACTIVE_CRON_WINDOW_DAYS,
): boolean {
  if (!lastActiveAt) return false;
  const clampedDays = Math.min(MAX_CRON_WINDOW_DAYS, Math.max(MIN_CRON_WINDOW_DAYS, windowDays));
  const ts = lastActiveAt instanceof Date ? lastActiveAt.getTime() : Date.parse(lastActiveAt);
  if (!Number.isFinite(ts)) return false;
  const elapsed = now.getTime() - ts;
  if (elapsed < 0) return true;
  return elapsed <= clampedDays * 86_400_000;
}

export const AI_QUOTA_BUCKETS = ["chat", "cron"] as const;
export type AiQuotaBucket = (typeof AI_QUOTA_BUCKETS)[number];
export const DEFAULT_CHAT_MONTHLY_LIMIT = 150;
export const DEFAULT_CRON_MONTHLY_LIMIT = 60;
