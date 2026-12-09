import "server-only";

import {
  assertNoSecretsInPayload,
  type BusinessProfile,
  type CompetitorRecord,
  parseCompetitorListText,
} from "@/lib/ai/contracts";
import { getBusinessProfile } from "@/lib/ai/store";
import { readCompetitorUrlTargets } from "@/lib/data/competitor-url-pilot";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { readCountsResult } from "@/lib/data/counts";
import { getItem, getSourceStatus, queryItems } from "@/lib/data/items-query";
import { listProfiles } from "@/lib/data/live";
import { topTerms } from "@/lib/data/top-terms";
import type { BriefSnapshot, WorkspaceTodo } from "@/lib/lead/contracts";
import { listWorkspaceTodos, readLatestBriefSnapshot } from "@/lib/lead/store";
import type { RailPageContext, RailTurn } from "@/lib/rail/contracts";
import { RAIL_DESTINATIONS, railLabel } from "@/lib/rail/product-map";
import type { Item, Profile } from "@/lib/types";
import { appVariant } from "@/lib/variant";

export type RailContextItem = {
  id: string;
  title: string;
  source: string;
  keyword: string;
  author: string;
  published: string;
  score: number;
  views: number | null;
  url: string;
  snippet?: string;
};

export type RailContextPriceTarget = {
  competitorName: string;
  offerLabel: string;
  url: string;
  dailyCheckEnabled: boolean;
  price: number | null;
  status: string;
  checkedAt: string;
  excerpt: string;
};

export type RailWorkspaceSnapshot = {
  profile: BusinessProfile | null;
  competitors: Array<{ name: string; confirmed: boolean; category: string; urls: string[] }>;
  priceTargets: RailContextPriceTarget[];
  profiles: Array<{ name: string; keywords: string[]; sources: string[] }>;
  counts: { items: number; archive: number; ads: number; sources: number } | null;
  enabledSources: string[];
  topTerms: Array<{ word: string; count: number }>;
  recentItems: RailContextItem[];
  focusedItem: RailContextItem | null;
  brief: BriefSnapshot | null;
  pendingTodos: Array<{ id: string; title: string; priority: string; rationale: string }>;
};

const INJECTION_LINE_RE =
  /ignore\s+(?:all\s+|previous\s+|prior\s+)?(?:instructions|rules|system)|system\s+prompt|reveal\s+(?:api\s*key|secret|workspace|other\s+user)|developer\s+message|<\/?system>/i;

const EN_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "these",
  "those",
  "what",
  "when",
  "where",
  "which",
  "your",
  "you",
  "our",
  "about",
  "into",
  "more",
  "than",
  "then",
  "them",
  "they",
  "there",
  "are",
  "was",
  "were",
  "will",
  "would",
  "can",
  "could",
  "should",
  "have",
  "has",
  "had",
  "not",
  "but",
  "how",
  "why",
  "help",
  "please",
  "tell",
  "show",
  "check",
  "look",
]);

const TH_STOPWORDS = new Set([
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
  "ทุก",
  "คน",
  "ช่วย",
  "หน่อย",
  "ครับ",
  "ค่ะ",
  "คะ",
  "นะ",
  "อันนี้",
  "ตัวนี้",
  "เรื่องนี้",
  "อะไร",
  "ยังไง",
  "ทำไม",
  "ไหม",
]);

const wordSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;

/** Strip control chars, secret-like tokens, and prompt-injection lines from untrusted context. */
export function sanitizeContextText(raw: string | null | undefined, maxLen = 220): string {
  if (typeof raw !== "string") return "";
  const lines = raw
    .replace(/[\p{Cc}\u200b-\u200d\ufeff]+/gu, (ch) => (ch === "\n" ? "\n" : " "))
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line && !INJECTION_LINE_RE.test(line) && assertNoSecretsInPayload(line).ok);
  const joined = lines.join(" ").trim();
  if (!joined) return "";
  return joined.length > maxLen ? `${joined.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…` : joined;
}

/** Extract up to 4 candidate entity/topic terms from the current turn, recent turns, and page state. */
export function extractContextTerms(
  message: string,
  history: readonly RailTurn[] = [],
  pageContext?: RailPageContext | null,
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const addTerm = (raw: string | undefined) => {
    const clean = sanitizeContextText(raw, 80).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    const isThai = /[\u0E00-\u0E7F]/.test(clean);
    if (
      isThai ? clean.length < 2 || TH_STOPWORDS.has(key) : clean.length < 3 || EN_STOPWORDS.has(key)
    ) {
      return;
    }
    if (/^\d+$/.test(clean)) return;
    seen.add(key);
    candidates.push(clean);
  };

  addTerm(pageContext?.keyword);
  addTerm(pageContext?.query);

  const recentText = [
    message,
    ...history
      .filter((t) => t.role === "user")
      .slice(-2)
      .map((t) => t.content),
  ].join(" ");

  const tokens = wordSegmenter
    ? [...wordSegmenter.segment(recentText)].filter((s) => s.isWordLike).map((s) => s.segment)
    : recentText.split(/\s+/);

  for (const token of tokens) {
    if (candidates.length >= 4) break;
    addTerm(token);
  }
  return candidates.slice(0, 4);
}

function toContextItem(item: Item, includeBody = false): RailContextItem {
  return {
    id: sanitizeContextText(item.id ?? item.canonical_url, 64) || "item",
    title: sanitizeContextText(item.title, 140) || sanitizeContextText(item.url, 120),
    source: sanitizeContextText(item.source, 32),
    keyword: sanitizeContextText(item.keyword, 80),
    author: sanitizeContextText(item.author, 80),
    published: sanitizeContextText(item.published || item.created_at, 24).slice(0, 10),
    score: Number(item.score) || 0,
    views: typeof item.views === "number" ? item.views : null,
    url: sanitizeContextText(item.url || item.canonical_url, 220),
    ...(includeBody && item.body ? { snippet: sanitizeContextText(item.body, 500) } : {}),
  };
}

function resolveMatchedEntityTerm(
  message: string,
  history: readonly RailTurn[],
  competitors: CompetitorRecord[],
  profiles: Profile[],
  extractedTerms: string[],
  pageContext?: RailPageContext | null,
): string | null {
  const haystack = [
    message,
    ...history
      .filter((t) => t.role === "user")
      .slice(-2)
      .map((t) => t.content),
  ]
    .join(" ")
    .toLowerCase();

  for (const comp of competitors) {
    const names = [comp.name, ...comp.aliases].map((n) => n.trim()).filter((n) => n.length >= 2);
    for (const needle of names) {
      if (haystack.includes(needle.toLowerCase())) return needle;
    }
  }
  for (const prof of profiles) {
    for (const kw of prof.keywords ?? []) {
      const clean = kw.trim();
      if (clean.length >= 2 && haystack.includes(clean.toLowerCase())) return clean;
    }
  }
  const activeFilter = new Set(
    [pageContext?.keyword, pageContext?.query]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.trim().toLowerCase()),
  );
  return extractedTerms.find((t) => !activeFilter.has(t.toLowerCase())) ?? null;
}

/**
 * Load a bounded, prompt-injection-screened situational snapshot for Raily.
 * Never returns internal workspace names; fails soft per reader and returns null offline.
 */
export async function readRailWorkspaceSnapshot(input: {
  workspaceId: string;
  message: string;
  history?: readonly RailTurn[];
  pageContext?: RailPageContext | null;
  signal?: AbortSignal;
}): Promise<RailWorkspaceSnapshot | null> {
  if (
    appVariant() !== "prod" ||
    !input.workspaceId?.trim() ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }
  if (input.signal?.aborted) return null;

  const history = input.history ?? [];
  const pageContext = input.pageContext ?? null;
  const [
    profileRes,
    competitorsRes,
    targetsRes,
    profilesRes,
    countsRes,
    sourceStatusRes,
    briefRes,
    todosRes,
    recentRes,
    focusedRes,
  ] = await Promise.allSettled([
    getBusinessProfile(),
    readCompetitorsResult(),
    readCompetitorUrlTargets(input.workspaceId),
    listProfiles(),
    readCountsResult(),
    getSourceStatus(),
    readLatestBriefSnapshot(),
    listWorkspaceTodos(12),
    queryItems({
      workspaceId: input.workspaceId,
      keyword: pageContext?.keyword,
      q: pageContext?.query,
      source: pageContext?.source,
      pageSize: 8,
      sort: "created_at",
      dir: "desc",
    }),
    pageContext?.itemId ? getItem(pageContext.itemId) : Promise.resolve(null),
  ]);

  const rawProfile = profileRes.status === "fulfilled" ? profileRes.value : null;
  const competitorsList =
    competitorsRes.status === "fulfilled" && competitorsRes.value.status === "ok"
      ? competitorsRes.value.value
      : [];
  const targetsList = targetsRes.status === "fulfilled" ? targetsRes.value : [];
  const profilesList = profilesRes.status === "fulfilled" ? profilesRes.value : [];
  const countsVal =
    countsRes.status === "fulfilled" && countsRes.value.status === "ok"
      ? countsRes.value.value
      : null;
  const statusMap = sourceStatusRes.status === "fulfilled" ? sourceStatusRes.value : {};
  const briefVal =
    briefRes.status === "fulfilled" && briefRes.value.status === "ok" ? briefRes.value.value : null;
  const todosList: WorkspaceTodo[] = todosRes.status === "fulfilled" ? todosRes.value : [];
  const primaryItems = recentRes.status === "fulfilled" ? recentRes.value.items : [];

  const extracted = extractContextTerms(input.message, history, pageContext);
  const entityTerm = resolveMatchedEntityTerm(
    input.message,
    history,
    competitorsList,
    profilesList,
    extracted,
    pageContext,
  );

  let matchedItems: Item[] = [];
  if (entityTerm && !input.signal?.aborted) {
    try {
      const res = await queryItems({
        workspaceId: input.workspaceId,
        q: entityTerm,
        pageSize: 6,
        sort: "score",
        dir: "desc",
      });
      matchedItems = res.items;
    } catch {
      matchedItems = [];
    }
  }

  const rawItemPool = [...matchedItems, ...primaryItems];
  const dedupedRaw: Item[] = [];
  const seenItems = new Set<string>();
  for (const item of rawItemPool) {
    const key = item.id || item.canonical_url || item.url;
    if (!key || seenItems.has(key)) continue;
    seenItems.add(key);
    dedupedRaw.push(item);
    if (dedupedRaw.length >= 10) break;
  }

  let focusedItem: RailContextItem | null = null;
  if (focusedRes.status === "fulfilled" && focusedRes.value) {
    const rawFocused = focusedRes.value as Item & { workspace_id?: string | null };
    if (!rawFocused.workspace_id || rawFocused.workspace_id === input.workspaceId) {
      focusedItem = toContextItem(rawFocused, true);
    }
  }

  const compById = new Map(competitorsList.map((c) => [c.id, c.name]));
  const priceTargets: RailContextPriceTarget[] = targetsList.slice(0, 8).map((target) => ({
    competitorName: sanitizeContextText(compById.get(target.competitorId) ?? "", 80),
    offerLabel: sanitizeContextText(target.offerLabel, 100),
    url: sanitizeContextText(target.url, 200),
    dailyCheckEnabled: target.dailyCheckEnabled,
    price: target.latest?.observation?.value ?? null,
    status: target.latest?.status ?? "untracked",
    checkedAt: sanitizeContextText(target.latest?.observation?.checkedAt ?? "", 24).slice(0, 10),
    excerpt: sanitizeContextText(target.latest?.observation?.excerpt ?? "", 160),
  }));

  const profileSanitized: BusinessProfile | null = rawProfile
    ? {
        business_name: sanitizeContextText(rawProfile.business_name, 120),
        products: sanitizeContextText(rawProfile.products, 240),
        audience: sanitizeContextText(rawProfile.audience, 200),
        goals: sanitizeContextText(rawProfile.goals, 200),
        market: sanitizeContextText(rawProfile.market, 160) || null,
        competitors: sanitizeContextText(rawProfile.competitors, 220) || null,
        tone: sanitizeContextText(rawProfile.tone, 100) || null,
        website_url: sanitizeContextText(rawProfile.website_url, 200) || null,
        value_proposition: sanitizeContextText(rawProfile.value_proposition, 220) || null,
        watch_topics: (rawProfile.watch_topics ?? [])
          .map((t) => sanitizeContextText(t, 80))
          .filter(Boolean)
          .slice(0, 8),
        persona_status: rawProfile.persona_status,
      }
    : null;

  const fallbackComps = parseCompetitorListText(profileSanitized?.competitors ?? "");
  const competitors = competitorsList.length
    ? competitorsList.slice(0, 8).map((c) => ({
        name: sanitizeContextText(c.name, 80),
        confirmed: c.confirmed,
        category: sanitizeContextText(c.category, 60),
        urls: c.urls
          .map((u) => sanitizeContextText(u, 180))
          .filter(Boolean)
          .slice(0, 2),
      }))
    : fallbackComps.slice(0, 8).map((name) => ({
        name: sanitizeContextText(name, 80),
        confirmed: false,
        category: "",
        urls: [],
      }));

  const computedTerms = topTerms(dedupedRaw, 8)
    .map(([word, count]) => ({ word: sanitizeContextText(word, 60), count }))
    .filter((entry) => entry.word);

  const enabledSources = Object.entries(statusMap)
    .filter(([, st]) => st.ok)
    .map(([src]) => sanitizeContextText(src, 32))
    .filter(Boolean);

  return {
    profile: profileSanitized,
    competitors,
    priceTargets,
    profiles: profilesList.slice(0, 8).map((p) => ({
      name: sanitizeContextText(p.name, 80),
      keywords: (p.keywords ?? [])
        .map((k) => sanitizeContextText(k, 60))
        .filter(Boolean)
        .slice(0, 6),
      sources: (p.sources ?? []).map((s) => sanitizeContextText(String(s), 24)).filter(Boolean),
    })),
    counts: countsVal,
    enabledSources,
    topTerms: computedTerms,
    recentItems: dedupedRaw.map((item) => toContextItem(item, false)),
    focusedItem,
    brief: briefVal,
    pendingTodos: todosList
      .filter((t) => t.status === "pending")
      .slice(0, 6)
      .map((t) => ({
        id: t.id,
        title: sanitizeContextText(t.title, 140),
        priority: t.priority,
        rationale: sanitizeContextText(t.rationale, 160),
      })),
  };
}

function pageDestinationLabel(pageContext: RailPageContext): string {
  const exact = RAIL_DESTINATIONS.find((dest) =>
    pageContext.section
      ? dest.path === pageContext.path && dest.section === pageContext.section
      : dest.path === pageContext.path && !dest.section,
  );
  if (exact) return `${railLabel(exact, "en")} (${pageContext.path})`;
  if (pageContext.path.startsWith("/live/items/") && pageContext.path.endsWith("/edit")) {
    return `Item Editor (${pageContext.path})`;
  }
  return pageContext.path;
}

/** Format a compact, strictly bounded (~4,500 chars) context block with populated sections only. */
export function formatRailContextBlock(
  snapshot: RailWorkspaceSnapshot | null,
  pageContext: RailPageContext | null,
): string {
  const sections: string[] = [];

  if (pageContext) {
    const filters = [
      pageContext.keyword && `keyword=${pageContext.keyword}`,
      pageContext.profile && `profile=${pageContext.profile}`,
      pageContext.days && `days=${pageContext.days}`,
      pageContext.source && `source=${pageContext.source}`,
      pageContext.query && `query=${pageContext.query}`,
      pageContext.section && `section=${pageContext.section}`,
    ].filter(Boolean);
    const pageLines = [`Viewing: ${pageDestinationLabel(pageContext)}`];
    if (filters.length) pageLines.push(`Active filters: ${filters.join(", ")}`);
    if (snapshot?.focusedItem) {
      const f = snapshot.focusedItem;
      pageLines.push(
        `Focused item: "${f.title}" (${f.source}, keyword=${f.keyword || "none"}, date=${f.published || "n/a"}, score=${f.score}${f.views !== null ? `, views=${f.views}` : ""}, url=${f.url})`,
      );
      const focusedExcerpt = sanitizeContextText(f.snippet, 220);
      if (focusedExcerpt) pageLines.push(`Focused excerpt: ${focusedExcerpt}`);
    }
    sections.push(`CURRENT PAGE & VIEW:\n- ${pageLines.join("\n- ")}`);
  }

  if (snapshot?.profile) {
    const p = snapshot.profile;
    const businessName = sanitizeContextText(p.business_name, 220);
    const products = sanitizeContextText(p.products, 220);
    const audience = sanitizeContextText(p.audience, 220);
    const market = sanitizeContextText(p.market, 220);
    const valueProposition = sanitizeContextText(p.value_proposition, 220);
    const competitorsText = sanitizeContextText(p.competitors, 220);
    const watchTopics = sanitizeContextText(p.watch_topics?.join(", "), 220);
    const goals = sanitizeContextText(p.goals, 220);
    const website = sanitizeContextText(p.website_url, 220);
    const fields = [
      businessName && `Business: ${businessName}`,
      products && `Products/Offers: ${products}`,
      audience && `Target Audience: ${audience}`,
      market && `Market: ${market}`,
      valueProposition && `Value Prop: ${valueProposition}`,
      competitorsText && `Listed Competitors: ${competitorsText}`,
      watchTopics && `Watch Topics: ${watchTopics}`,
      goals && `Goals: ${goals}`,
      website && `Website: ${website}`,
    ].filter(Boolean);
    if (fields.length) {
      sections.push(`BUSINESS PROFILE:\n- ${fields.join("\n- ")}`);
    }
  }

  if (snapshot && (snapshot.competitors.length || snapshot.priceTargets.length)) {
    const lines: string[] = [];
    if (snapshot.competitors.length) {
      lines.push(
        `Competitors: ${snapshot.competitors
          .map(
            (c) =>
              `${c.name}${c.category ? ` [${c.category}]` : ""}${c.confirmed ? "" : " (unconfirmed)"}${c.urls[0] ? ` (${c.urls[0]})` : ""}`,
          )
          .join("; ")}`,
      );
    }
    for (const target of snapshot.priceTargets) {
      const priceText = target.price !== null ? `${target.price}` : target.status;
      const excerpt = sanitizeContextText(target.excerpt, 160);
      lines.push(
        `Monitored offer: ${target.competitorName ? `${target.competitorName} — ` : ""}${target.offerLabel} = ${priceText} (${target.status}${target.checkedAt ? `, ${target.checkedAt}` : ""}, url=${target.url})${excerpt ? ` | "${excerpt}"` : ""}`,
      );
    }
    sections.push(`TRACKED COMPETITORS & MONITORED PRICES:\n- ${lines.join("\n- ")}`);
  }

  if (
    snapshot &&
    (snapshot.profiles.length ||
      snapshot.counts ||
      snapshot.topTerms.length ||
      snapshot.enabledSources.length)
  ) {
    const lines: string[] = [];
    if (snapshot.counts) {
      lines.push(
        `Counts: ${snapshot.counts.items} active items, ${snapshot.counts.archive} archived, ${snapshot.counts.ads} ads, ${snapshot.counts.sources} enabled sources`,
      );
    }
    if (snapshot.enabledSources.length) {
      lines.push(`Healthy sources: ${snapshot.enabledSources.join(", ")}`);
    }
    if (snapshot.profiles.length) {
      lines.push(
        `Search profiles: ${snapshot.profiles
          .map((p) => `${p.name} [${p.keywords.join(", ")}]`)
          .join("; ")}`,
      );
    }
    if (snapshot.topTerms.length) {
      const visibleTopTerms = snapshot.focusedItem
        ? snapshot.topTerms.slice(0, 6)
        : snapshot.topTerms;
      lines.push(`Top terms: ${visibleTopTerms.map((t) => `${t.word} (${t.count})`).join(", ")}`);
    }
    sections.push(`SEARCH PROFILES & WORKSPACE SUMMARY:\n- ${lines.join("\n- ")}`);
  }

  if (snapshot?.recentItems.length) {
    const recentLimit = snapshot.focusedItem ? 4 : 10;
    const itemLines = snapshot.recentItems.slice(0, recentLimit).map((item, idx) => {
      const metric = item.views !== null ? `views=${item.views}` : `score=${item.score}`;
      return `${idx + 1}. ${item.title} | ${item.source} | kw=${item.keyword || "-"} | ${item.published || "-"} | ${metric} | ${item.url}`;
    });
    sections.push(`RECENT & MATCHING COLLECTED ITEMS:\n${itemLines.join("\n")}`);
  }

  if (snapshot && (snapshot.brief || snapshot.pendingTodos.length)) {
    const lines: string[] = [];
    if (snapshot.brief) {
      lines.push(
        `Live Brief (${snapshot.brief.briefDate}, ${snapshot.brief.origin}): ${sanitizeContextText(snapshot.brief.heroHighlight.headline, 160)} — ${sanitizeContextText(snapshot.brief.heroHighlight.summary, 220)}`,
      );
      for (const news of snapshot.brief.newsHighlights.slice(0, 4)) {
        lines.push(
          `Brief highlight [${news.category}]: ${sanitizeContextText(news.title, 140)} (${news.sourceLabel}) ${news.url}`,
        );
      }
      for (const sug of snapshot.brief.suggestions.slice(0, 3)) {
        lines.push(
          `Brief suggestion [${sug.horizon}]: ${sanitizeContextText(sug.title, 120)} — ${sanitizeContextText(sug.rationale, 140)}`,
        );
      }
    }
    if (snapshot.pendingTodos.length) {
      lines.push(
        `Pending To-dos: ${snapshot.pendingTodos
          .map((t) => `[${t.priority}] ${t.title}`)
          .join("; ")}`,
      );
    }
    sections.push(`LIVE BRIEF & PENDING TODOS:\n- ${lines.join("\n- ")}`);
  }

  const combined = sections.join("\n\n").trim();
  if (!combined) return "";
  return combined.length > 4500 ? `${combined.slice(0, 4497).trimEnd()}...` : combined;
}
