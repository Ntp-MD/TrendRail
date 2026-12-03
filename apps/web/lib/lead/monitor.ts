import "server-only";

import { callServerLlm } from "@/lib/ai/adapters/server";
import type { BusinessProfile } from "@/lib/ai/contracts";
import { refundBucketQuota, reserveBucketQuota } from "@/lib/ai/quota";
import { collectGnews, collectYoutube } from "@/lib/collect/sources";
import {
  type BriefNewsHighlight,
  type BriefSnapshot,
  type BriefSuggestion,
  type BriefTrendPoint,
  buildAuthQuickLink,
  isBriefSnapshot,
  isSafeQuickLinkUrl,
  type PersonaAuthChannelKind,
  type PublicPersonaContext,
  type RailQuickLinkCard,
  type TodoPriority,
} from "@/lib/lead/contracts";

export type CollectedPublicSignal = {
  title: string;
  summary: string;
  url: string;
  sourceLabel: string;
  category: "competitor" | "market";
  publishedAt?: string;
};

export type SuggestedTodoDraft = {
  title: string;
  rationale: string;
  priority: TodoPriority;
  evidenceUrls: string[];
};

function shortSummary(body: string, fallback: string): string {
  const clean = body.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  return clean.length > 180 ? `${clean.slice(0, 177)}...` : clean;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/** Collect bounded public GNews + YouTube signals from PublicPersonaContext (never throws). */
export async function collectPublicSignalsForPersona(
  publicPersona: PublicPersonaContext,
  options: { maxTopics?: number; maxAgeDays?: number; timeoutMs?: number } = {},
): Promise<{ signals: CollectedPublicSignal[]; errors: string[] }> {
  const maxTopics = Math.min(4, Math.max(1, options.maxTopics ?? 2));
  const maxAgeDays = Math.min(30, Math.max(1, options.maxAgeDays ?? 7));
  const timeoutMs = Math.min(20_000, Math.max(2_000, options.timeoutMs ?? 9_000));

  const rawQueries = [
    ...publicPersona.competitors.slice(0, 2),
    ...publicPersona.watchTopics.slice(0, 2),
    publicPersona.products,
    publicPersona.businessName,
  ]
    .map((q) => q.trim())
    .filter(Boolean);

  const queries: string[] = [];
  const seenQ = new Set<string>();
  for (const q of rawQueries) {
    const key = q.toLowerCase();
    if (seenQ.has(key)) continue;
    seenQ.add(key);
    queries.push(q);
    if (queries.length >= maxTopics) break;
  }

  if (queries.length === 0) return { signals: [], errors: [] };

  const competitorNeedles = publicPersona.competitors.map((c) => c.toLowerCase()).filter(Boolean);
  const errors: string[] = [];
  const signals: CollectedPublicSignal[] = [];
  const seenUrls = new Set<string>();

  const tasks = queries.flatMap((q) => [
    withTimeout(collectGnews(q, maxAgeDays), timeoutMs, {
      items: [],
      errors: ["gnews timeout"],
    }),
    withTimeout(collectYoutube(q, maxAgeDays), timeoutMs, {
      items: [],
      errors: ["youtube timeout"],
    }),
  ]);

  const results = await Promise.allSettled(tasks);
  for (const entry of results) {
    if (entry.status !== "fulfilled") {
      errors.push("collector rejected");
      continue;
    }
    errors.push(...entry.value.errors);
    for (const item of entry.value.items) {
      if (!item.url || !isSafeQuickLinkUrl(item.url) || seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      const haystack = `${item.title} ${item.body} ${item.keyword}`.toLowerCase();
      const isCompetitor = competitorNeedles.some((needle) => haystack.includes(needle));
      signals.push({
        title: item.title.trim().slice(0, 180) || item.url,
        summary: shortSummary(item.body, item.title.trim().slice(0, 140)),
        url: item.url,
        sourceLabel: item.source === "youtube" ? "YouTube" : "Google News",
        category: isCompetitor ? "competitor" : "market",
        publishedAt: item.published?.slice(0, 10) || item.created_at?.slice(0, 10),
      });
      if (signals.length >= 12) break;
    }
    if (signals.length >= 12) break;
  }

  return { signals, errors };
}

function buildFallbackTrendSeries(
  signals: CollectedPublicSignal[],
  todayIso: string,
): BriefTrendPoint[] {
  const base = new Date(`${todayIso}T00:00:00Z`);
  const points: BriefTrendPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(base.getTime() - offset * 86_400_000);
    const key = day.toISOString().slice(0, 10);
    const label = key.slice(5);
    const matching = signals.filter((s) => (s.publishedAt ?? "").startsWith(key));
    const marketSignals = matching.filter((s) => s.category === "market").length;
    const competitorSignals = matching.filter((s) => s.category === "competitor").length;
    points.push({ label, marketSignals, competitorSignals });
  }
  const hasDated = points.some((p) => p.marketSignals > 0 || p.competitorSignals > 0);
  if (!hasDated && signals.length > 0 && points.length > 0) {
    points[points.length - 1] = {
      label: points[points.length - 1]!.label,
      marketSignals: signals.filter((s) => s.category === "market").length,
      competitorSignals: signals.filter((s) => s.category === "competitor").length,
    };
  }
  return points;
}

function buildFallbackBrief(
  publicPersona: PublicPersonaContext,
  signals: CollectedPublicSignal[],
  origin: BriefSnapshot["origin"],
  briefDate: string,
): { snapshot: BriefSnapshot; suggestedTodos: SuggestedTodoDraft[] } {
  const topComp = signals.find((s) => s.category === "competitor");
  const topSignal = topComp ?? signals[0];
  const businessLabel = publicPersona.businessName || publicPersona.products || "ธุรกิจของคุณ";

  const newsHighlights: BriefNewsHighlight[] = signals.slice(0, 4).map((s, idx) => ({
    id: `sig-${idx + 1}`,
    title: s.title,
    summary: s.summary,
    category: s.category,
    sourceLabel: s.sourceLabel,
    url: s.url,
    publishedAt: s.publishedAt,
  }));

  const heroHighlight: BriefSnapshot["heroHighlight"] = topSignal
    ? {
        headline: topSignal.title,
        summary: topSignal.summary,
        signalKind: topSignal.category === "competitor" ? "competitor" : "trend",
        sourceLabel: topSignal.sourceLabel,
        sourceUrl: topSignal.url,
        observedAt: topSignal.publishedAt || briefDate,
        followUpPrompt: `ช่วยวิเคราะห์ผลกระทบต่อ ${businessLabel} จากข่าว "${topSignal.title.slice(0, 60)}"`,
      }
    : {
        headline: `พร้อมจับสัญญาณตลาดและคู่แข่งสำหรับ ${businessLabel}`,
        summary:
          "ระบบเตรียมโครง Business Persona เรียบร้อยแล้ว — สามารถถาม Raily เพื่อเจาะข่าวล่าสุดหรือกด Quick Link ดูช่องทางที่ต้องล็อกอินได้เลย",
        signalKind: "opportunity",
        observedAt: briefDate,
        followUpPrompt: `ช่วงนี้ ${businessLabel} ควรจับตาคู่แข่งหรือเทรนด์ไหนเป็นพิเศษ?`,
      };

  const primaryComp = publicPersona.competitors[0] || publicPersona.products || businessLabel;
  const suggestions: BriefSuggestion[] = [
    {
      id: "sug-watch-1",
      title: topSignal
        ? `เช็กประเด็นเด่น: ${topSignal.title.slice(0, 80)}`
        : `ทบทวนจุดขายของ ${businessLabel} เทียบตลาดล่าสุด`,
      rationale: topSignal
        ? `พบสัญญาณล่าสุดจาก ${topSignal.sourceLabel} ที่เกี่ยวกับกลุ่มลูกค้าของคุณ`
        : "ยังไม่มีข่าวใหม่ในรอบนี้ — แนะนำเช็กแอดและโพสต์ล่าสุดผ่าน Quick Link",
      horizon: "now",
      relatedUrls: topSignal ? [topSignal.url] : undefined,
    },
    {
      id: "sug-watch-2",
      title: `ติดตามความเคลื่อนไหวโฆษณาของ ${primaryComp}`,
      rationale: "เทียบข้อความขายและข้อเสนอบน Meta / TikTok ซึ่งเป็นช่องทางที่ต้องเปิดดูผ่านลิงก์ตรง",
      horizon: "this_week",
    },
  ];

  const suggestedTodos: SuggestedTodoDraft[] = [
    {
      title: topSignal
        ? `อ่านและสรุปมุมต่อยอดจาก: ${topSignal.title.slice(0, 100)}`
        : `ตรวจสอบความเคลื่อนไหวล่าสุดของ ${primaryComp}`,
      rationale: suggestions[0]!.rationale,
      priority: "high",
      evidenceUrls: topSignal ? [topSignal.url] : [],
    },
    {
      title: `เช็กโฆษณาล่าสุดของ ${primaryComp} ผ่าน Meta Ad Library`,
      rationale: "ดูว่าคู่แข่งเน้นโปรโมชันหรือจุดขายแบบไหนในช่วงนี้",
      priority: "medium",
      evidenceUrls: [],
    },
  ];

  return {
    snapshot: {
      briefDate,
      origin,
      heroHighlight,
      trendSeries: buildFallbackTrendSeries(signals, briefDate),
      newsHighlights,
      suggestions,
      generatedAt: new Date().toISOString(),
    },
    suggestedTodos,
  };
}

function stripJsonFence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1]!.trim() : text.trim();
}

/** Synthesize a grounded Live Brief snapshot, respecting separate cron/chat AI quota buckets. */
export async function synthesizeBriefSnapshot(input: {
  publicPersona: PublicPersonaContext;
  signals: CollectedPublicSignal[];
  origin: BriefSnapshot["origin"];
  briefDate?: string;
  useLlm?: boolean;
  workspaceId?: string;
  quotaBucket?: "chat" | "cron";
}): Promise<{
  snapshot: BriefSnapshot;
  suggestedTodos: SuggestedTodoDraft[];
  usedLlm: boolean;
  quotaSkipped?: boolean;
}> {
  const briefDate = input.briefDate || new Date().toISOString().slice(0, 10);
  const fallback = buildFallbackBrief(input.publicPersona, input.signals, input.origin, briefDate);

  if (!input.useLlm || !input.workspaceId || input.signals.length === 0) {
    return { ...fallback, usedLlm: false };
  }

  let reserved = false;
  if (input.quotaBucket) {
    try {
      const res = await reserveBucketQuota(input.quotaBucket, input.workspaceId);
      if (!res.allowed) {
        return { ...fallback, usedLlm: false, quotaSkipped: true };
      }
      reserved = true;
    } catch {
      // Allow graceful synthesis if quota table is not yet migrated; never crash Cron.
    }
  }

  const prompt = [
    "You are TrendRail's AI Business Lead Assistant. Produce ONE valid JSON object matching BriefSnapshot with zero extra text.",
    `Date: ${briefDate}, Origin: ${input.origin}`,
    `Public Business Persona: ${JSON.stringify(input.publicPersona)}`,
    `Collected Public Signals (cite ONLY these URLs): ${JSON.stringify(input.signals.slice(0, 8))}`,
    `Required JSON keys: {"heroHighlight":{"headline":string,"summary":string,"signalKind":"opportunity"|"competitor"|"trend","sourceLabel":string,"sourceUrl":string,"observedAt":string,"followUpPrompt":string},"suggestions":[{"id":string,"title":string,"rationale":string,"horizon":"now"|"this_week"|"watch"}],"todos":[{"title":string,"rationale":string,"priority":"high"|"medium"|"low"}]}`,
    "Write headlines, summaries, suggestions, and todos in natural Thai business language grounded strictly in the provided signals.",
  ].join("\n");

  try {
    const llm = await callServerLlm(prompt, {
      temperature: 0.2,
      maxOutputTokens: 900,
      timeoutMs: 12_000,
    });
    if (!llm.ok) {
      if (reserved && input.quotaBucket) {
        await refundBucketQuota(input.quotaBucket, input.workspaceId).catch(() => {});
      }
      return { ...fallback, usedLlm: false };
    }
    const parsed = JSON.parse(stripJsonFence(llm.text)) as Record<string, unknown>;
    const candidate: BriefSnapshot = {
      briefDate,
      origin: input.origin,
      heroHighlight: parsed.heroHighlight as BriefSnapshot["heroHighlight"],
      trendSeries: fallback.snapshot.trendSeries,
      newsHighlights: fallback.snapshot.newsHighlights,
      suggestions: Array.isArray(parsed.suggestions)
        ? (parsed.suggestions as BriefSuggestion[]).slice(0, 4)
        : fallback.snapshot.suggestions,
      generatedAt: new Date().toISOString(),
    };
    if (!isBriefSnapshot(candidate)) {
      if (reserved && input.quotaBucket) {
        await refundBucketQuota(input.quotaBucket, input.workspaceId).catch(() => {});
      }
      return { ...fallback, usedLlm: false };
    }
    const todos = Array.isArray(parsed.todos)
      ? (parsed.todos as Array<Record<string, unknown>>)
          .filter((t) => typeof t?.title === "string" && t.title.trim())
          .slice(0, 3)
          .map((t) => ({
            title: String(t.title).trim().slice(0, 240),
            rationale: typeof t.rationale === "string" ? t.rationale.trim().slice(0, 500) : "",
            priority: (["high", "medium", "low"].includes(String(t.priority))
              ? String(t.priority)
              : "medium") as TodoPriority,
            evidenceUrls: [],
          }))
      : fallback.suggestedTodos;
    return {
      snapshot: candidate,
      suggestedTodos: todos.length ? todos : fallback.suggestedTodos,
      usedLlm: true,
    };
  } catch {
    if (reserved && input.quotaBucket) {
      await refundBucketQuota(input.quotaBucket, input.workspaceId).catch(() => {});
    }
    return { ...fallback, usedLlm: false };
  }
}

const CHANNEL_TRIGGERS: Array<[RegExp, PersonaAuthChannelKind]> = [
  [/\b(fb\s*ads?|facebook\s*ads?|meta\s*ads?|ad\s*library)\b|ยิงแอด|โฆษณาเฟซ|แอดคู่แข่ง/i, "meta_ads"],
  [/\b(tiktok\s*ads?|creative\s*center)\b|แอดติ๊กต็อก|โฆษณาติ๊กต็อก/i, "tiktok_ads"],
  [/\btiktok\b|ติ๊กต็อก/i, "tiktok_account"],
  [/\b(facebook|fb\s*page)\b|เพจเฟซ|กลุ่มเฟซ/i, "facebook_page"],
  [/\b(instagram|ig)\b|ไอจี/i, "instagram"],
  [/\b(line\s*oa|line\s*official)\b|ไลน์\s*โอเอ/i, "line_oa"],
  [/\b(ga4|google\s*analytics|ads\s*manager|dashboard|conversion|roas|revenue)\b|ยอดขายจริง|หลังบ้าน/i, "analytics"],
  [/\b(shopee|lazada|marketplace)\b|มาร์เก็ตเพลส/i, "marketplace"],
];

/** Suggest Auth-gated Quick Link cards deterministically based on question, uncertainty, and Persona. */
export function suggestAuthQuickLinksForContext(input: {
  message?: string;
  publicPersona?: PublicPersonaContext | null;
  authChannels?: BusinessProfile["auth_channels"];
  uncertain?: boolean;
  extraKinds?: PersonaAuthChannelKind[];
}): RailQuickLinkCard[] {
  const message = input.message ?? "";
  const query =
    input.publicPersona?.competitors[0] ||
    input.publicPersona?.watchTopics[0] ||
    input.publicPersona?.products ||
    "";

  const kinds = new Set<PersonaAuthChannelKind>(input.extraKinds ?? []);
  for (const [pattern, kind] of CHANNEL_TRIGGERS) {
    if (pattern.test(message)) kinds.add(kind);
  }
  for (const saved of input.authChannels ?? []) {
    if (saved?.kind) kinds.add(saved.kind);
  }
  if (input.uncertain && kinds.size === 0) {
    kinds.add("meta_ads");
    kinds.add("tiktok_ads");
  }

  const cards: RailQuickLinkCard[] = [];
  const seenUrls = new Set<string>();

  for (const saved of input.authChannels ?? []) {
    if (!saved?.url || !kinds.has(saved.kind)) continue;
    const card = buildAuthQuickLink({
      channelKind: saved.kind,
      query: saved.label || query,
      url: saved.url,
      reasonTh: saved.note ?? undefined,
    });
    if (card && !seenUrls.has(card.url)) {
      seenUrls.add(card.url);
      cards.push(card);
    }
  }

  for (const kind of kinds) {
    if (cards.length >= 4) break;
    const card = buildAuthQuickLink({ channelKind: kind, query });
    if (card && !seenUrls.has(card.url)) {
      seenUrls.add(card.url);
      cards.push(card);
    }
  }

  return cards.slice(0, 4);
}
