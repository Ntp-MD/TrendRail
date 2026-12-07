import "server-only";

import { callServerLlm } from "@/lib/ai/adapters/server";
import type { BusinessProfile } from "@/lib/ai/contracts";
import { refundBucketQuota, reserveBucketQuota } from "@/lib/ai/quota";
import { type CollectResult, collectGnews, collectYoutube } from "@/lib/collect/sources";
import {
  applyNegativeFilters,
  type BriefNewsHighlight,
  type BriefSnapshot,
  type BriefSuggestion,
  type BriefTrendPoint,
  buildAuthQuickLink,
  cleanTruncate,
  decodeHtmlText,
  type EvidenceGap,
  isBriefSnapshot,
  isSafeQuickLinkUrl,
  MONITOR_SOURCES,
  type MonitorSource,
  type PersonaAuthChannelKind,
  type PublicPersonaContext,
  type RailQuickLinkCard,
  rankSignalsByPersona,
  type ScanReceipt,
  type SourceCheck,
  scorePersonaRelevance,
  type TodoPriority,
} from "@/lib/lead/contracts";

export type CollectedPublicSignal = {
  deltaTag?: "NEW" | "UPDATED" | "ALREADY_COVERED";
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
  const decoded = decodeHtmlText(body);
  if (!decoded) return cleanTruncate(fallback, 140);
  return cleanTruncate(decoded, 180);
}

const providers = { "Google News": collectGnews, YouTube: collectYoutube };
const canaries = new Map<MonitorSource, { expires: number; result: Promise<boolean> }>();

async function querySource(
  source: MonitorSource,
  query: string,
  days: number,
  timeout: number,
): Promise<CollectResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      providers[source](query, days),
      new Promise<CollectResult>((resolve) => {
        timer = setTimeout(() => resolve({ items: [], errors: [`${source} timeout`] }), timeout);
      }),
    ]);
  } catch {
    return { items: [], errors: [`${source} request failed`] };
  } finally {
    clearTimeout(timer);
  }
}

function canaryPassed(source: MonitorSource, timeout: number): Promise<boolean> {
  const cached = canaries.get(source);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = querySource(source, "ราคาทอง", 7, timeout).then(
    (check) => !check.errors.length && check.items.some((item) => isSafeQuickLinkUrl(item.url)),
  );
  canaries.set(source, { expires: Date.now() + 30 * 60_000, result });
  return result;
}

/** Collect bounded public GNews + YouTube signals from PublicPersonaContext (never throws). */
export async function collectPublicSignalsForPersona(
  publicPersona: PublicPersonaContext,
  options: { maxTopics?: number; maxAgeDays?: number; timeoutMs?: number } = {},
): Promise<{ signals: CollectedPublicSignal[]; errors: string[]; scanReceipt: ScanReceipt }> {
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

  const scanReceipt: ScanReceipt = {
    sources: { "Google News": "skipped_unconfigured", YouTube: "skipped_unconfigured" },
    kept: 0,
  };
  if (queries.length === 0) return { signals: [], errors: [], scanReceipt };

  const competitorNeedles = publicPersona.competitors.map((c) => c.toLowerCase()).filter(Boolean);
  const errors: string[] = [];
  const signals: CollectedPublicSignal[] = [];
  const seenUrls = new Set<string>();

  const results = await Promise.all(
    queries.flatMap((query) =>
      MONITOR_SOURCES.map(async (source) => {
        const result = await querySource(source, query, maxAgeDays, timeoutMs);
        const usable = result.items.some((item) => isSafeQuickLinkUrl(item.url));
        let status: SourceCheck;
        if (result.errors.length || (result.items.length && !usable)) {
          status = usable ? "degraded_partial" : "blocked_or_error";
        } else if (usable) {
          status = "ok_with_items";
        } else {
          status = (await canaryPassed(source, timeoutMs)) ? "ok_empty" : "blocked_or_error";
        }
        return { source, status, ...result };
      }),
    ),
  );
  for (const source of MONITOR_SOURCES) {
    const checks = results
      .filter((result) => result.source === source)
      .map((result) => result.status);
    if (checks.every((status) => status === "blocked_or_error"))
      scanReceipt.sources[source] = "blocked_or_error";
    else if (
      checks.some((status) => status === "blocked_or_error" || status === "degraded_partial")
    )
      scanReceipt.sources[source] = "degraded_partial";
    else
      scanReceipt.sources[source] = checks.includes("ok_with_items") ? "ok_with_items" : "ok_empty";
  }
  for (const result of results) {
    errors.push(...result.errors);
    if (!result.errors.length && result.status === "blocked_or_error")
      errors.push(`${result.source} returned no verifiable results`);
    for (const item of result.items) {
      if (signals.length >= 12) break;
      if (!item.url || !isSafeQuickLinkUrl(item.url) || seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      const haystack = `${item.title} ${item.body}`.toLowerCase();
      const isCompetitor = competitorNeedles.some((needle) => haystack.includes(needle));
      signals.push({
        title: cleanTruncate(item.title, 180) || item.url,
        summary: shortSummary(item.body, item.title),
        url: item.url,
        sourceLabel: item.source === "youtube" ? "YouTube" : "Google News",
        category: isCompetitor ? "competitor" : "market",
        publishedAt: item.published?.slice(0, 10) || item.created_at?.slice(0, 10),
      });
    }
  }

  scanReceipt.kept = signals.length;
  return { signals, errors, scanReceipt };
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
  scanReceipt?: ScanReceipt,
  evidenceGaps: EvidenceGap[] = [],
): { snapshot: BriefSnapshot; suggestedTodos: SuggestedTodoDraft[] } {
  const displaySignals = signals.map((signal) => {
    const title = cleanTruncate(signal.title, 180) || signal.url;
    return {
      ...signal,
      title,
      summary: cleanTruncate(signal.summary, 180) || title,
    };
  });
  const topComp = displaySignals.find((s) => s.category === "competitor");
  const topSignal = topComp ?? displaySignals[0];
  const businessLabel =
    decodeHtmlText(publicPersona.businessName || publicPersona.products || "ธุรกิจของคุณ") ||
    "ธุรกิจของคุณ";

  const newsHighlights: BriefNewsHighlight[] = displaySignals.slice(0, 4).map((s, idx) => ({
    deltaTag: s.deltaTag === "ALREADY_COVERED" ? undefined : s.deltaTag,
    id: `sig-${idx + 1}`,
    title: s.title,
    summary: s.summary,
    category: s.category,
    sourceLabel: s.sourceLabel,
    url: s.url,
    publishedAt: s.publishedAt,
  }));

  if (!topSignal) {
    const missing =
      scanReceipt &&
      MONITOR_SOURCES.filter(
        (source) => !["ok_with_items", "ok_empty"].includes(scanReceipt.sources[source]),
      );
    const healthy = missing?.length === 0;
    return {
      snapshot: {
        briefDate,
        origin,
        scanReceipt,
        evidenceGaps,
        heroHighlight: {
          headline: healthy ? "ไม่พบรายการใหม่จากการค้นหารอบนี้" : "ข้อมูลรอบนี้ยังไม่พอสรุปความเคลื่อนไหว",
          summary: healthy
            ? scanReceipt?.previouslyCovered
              ? `ตรวจ Google News และ YouTube แล้ว พบ ${scanReceipt.previouslyCovered} รายการที่เคยรายงาน โดยไม่มีข้อมูลใหม่ในรายการที่ตรวจ`
              : "Google News และ YouTube ตอบคำค้นทดสอบได้ แต่ไม่พบรายการตรงกับคำค้นของธุรกิจในช่วงที่ตรวจ"
            : missing?.length
              ? `ยังยืนยันผลการค้นหาจาก ${missing.join(" และ ")} ไม่ได้ ลองตรวจแหล่งเหล่านี้อีกครั้ง`
              : "ยังไม่มีผลตรวจแหล่งข้อมูลที่ยืนยันได้สำหรับรอบนี้",
          signalKind: "trend",
          observedAt: briefDate,
          followUpPrompt: `ควรตรวจแหล่งใดเพิ่มเติมสำหรับ ${businessLabel}?`,
        },
        trendSeries: [],
        newsHighlights: [],
        suggestions: [],
        generatedAt: new Date().toISOString(),
      },
      suggestedTodos: [],
    };
  }
  const tiers = displaySignals.map((s) =>
    scorePersonaRelevance(s, {
      competitors: publicPersona.competitors,
      watchTopics: publicPersona.watchTopics,
      products: publicPersona.products,
      audience: publicPersona.audience,
      market: publicPersona.market,
      category: s.category,
    }),
  );
  const hasRadarHit = tiers.some((t) => t.tier !== "low");
  const heroHighlight: BriefSnapshot["heroHighlight"] = hasRadarHit
    ? {
        headline: topSignal.title,
        summary: topSignal.summary,
        signalKind: topSignal.category === "competitor" ? "competitor" : "trend",
        sourceLabel: topSignal.sourceLabel,
        sourceUrl: topSignal.url,
        observedAt: topSignal.publishedAt || briefDate,
        followUpPrompt: `ช่วยวิเคราะห์ผลกระทบต่อ ${businessLabel} จากข่าว "${cleanTruncate(topSignal.title, 60)}"`,
      }
    : {
        headline: `นอกเรดาร์วันนี้: ${cleanTruncate(topSignal.title, 80)}`,
        summary: cleanTruncate(
          `พบ ${displaySignals.length} รายการที่ไม่ตรงกับคำค้นของ${businessLabel}โดยตรง ` +
            `อาจเป็นมุมที่เรามองข้าม ลองดูว่าหัวข้อไหนควรเพิ่มเข้า watch list ` +
            `ก่อนตัดสินใจทำอะไรกับมัน — ${topSignal.summary}`,
          500,
        ),
        signalKind: "trend",
        sourceLabel: topSignal.sourceLabel,
        sourceUrl: topSignal.url,
        observedAt: topSignal.publishedAt || briefDate,
        followUpPrompt: `เรื่องไหนใน ${displaySignals.length} รายการนอกเรดาร์นี้ควรเพิ่มเข้า watch list ของ${businessLabel}?`,
      };

  const suggestions: BriefSuggestion[] = hasRadarHit
    ? [
        {
          id: "sug-watch-1",
          title: `เช็กประเด็นเด่น: ${cleanTruncate(topSignal.title, 80)}`,
          rationale: `พบรายการจาก ${topSignal.sourceLabel} ที่ตรงกับคำค้นของธุรกิจ`,
          horizon: "now",
          relatedUrls: [topSignal.url],
        },
      ]
    : [
        {
          id: "sug-watch-blindspot",
          title: `ทบทวน ${displaySignals.length} เรื่องนอกเรดาร์ก่อนทิ้ง`,
          rationale: "ไม่มีรายการตรง persona ชัดเจน อย่าเพิ่งขยับ แค่ดูว่าควรตามหัวข้อไหนต่อ",
          horizon: "watch",
          relatedUrls: displaySignals.slice(0, 4).map((s) => s.url),
        },
      ];

  const suggestedTodos: SuggestedTodoDraft[] = hasRadarHit
    ? [
        {
          title: cleanTruncate(`อ่านและสรุปมุมต่อยอดจาก: ${topSignal.title}`, 240),
          rationale: cleanTruncate(suggestions[0]!.rationale, 240),
          priority: "high",
          evidenceUrls: [topSignal.url],
        },
      ]
    : [
        {
          title: cleanTruncate(`ดูว่าเรื่องนอกเรดาร์ควรเข้า watch list ไหม: ${topSignal.title}`, 240),
          rationale: "เรื่องใหม่อาจสำคัญแต่ยังไม่ตรงคำค้นเดิม",
          priority: "medium",
          evidenceUrls: [topSignal.url],
        },
      ];

  return {
    snapshot: {
      briefDate,
      origin,
      heroHighlight,
      scanReceipt,
      evidenceGaps,
      trendSeries: buildFallbackTrendSeries(displaySignals, briefDate),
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
  scanReceipt?: ScanReceipt;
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
  const { kept: gatedSignals, filtered } = applyNegativeFilters(
    input.signals,
    input.publicPersona.excludedTopics,
  );
  const signals = rankSignalsByPersona(gatedSignals, input.publicPersona);
  const receipt: ScanReceipt | undefined = input.scanReceipt
    ? { ...input.scanReceipt, kept: signals.length, filteredOut: filtered.length }
    : undefined;
  const evidenceGaps: EvidenceGap[] = [
    ...filtered.slice(0, 10).map(({ signal, reason }) => ({
      source: "persona-gate",
      reason: `"${signal.title.slice(0, 80)}" — ${reason}`,
    })),
    ...(receipt
      ? MONITOR_SOURCES.filter(
          (source) => !["ok_with_items", "ok_empty"].includes(receipt.sources[source]),
        ).map((source) => ({
          source,
          reason: `unverifiable this run (${receipt.sources[source]})`,
        }))
      : []),
  ];
  const fallback = buildFallbackBrief(
    input.publicPersona,
    signals,
    input.origin,
    briefDate,
    receipt,
    evidenceGaps,
  );

  if (!input.useLlm || !input.workspaceId || signals.length === 0) {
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
      return { ...fallback, usedLlm: false };
    }
  }

  const evidence = signals.slice(0, 8);
  const evidenceUrls = new Set(evidence.map((signal) => signal.url));
  function hasCitations(urls: unknown): urls is string[] {
    return Array.isArray(urls) && urls.length > 0 && urls.every((url) => evidenceUrls.has(url));
  }
  const prompt = [
    "You are TrendRail's AI Business Lead Assistant. Produce ONE valid JSON object matching BriefSnapshot with zero extra text.",
    `Date: ${briefDate}, Origin: ${input.origin}`,
    `Public Business Persona: ${JSON.stringify(input.publicPersona)}`,
    `Collected Public Signals (cite ONLY these URLs): ${JSON.stringify(evidence)}`,
    "Explain why the lead item matters to this business, what evidence would change that read and one low-cost test. Preserve conflicting prices and dates as separate observations. Only mention figures found in the evidence. Never promise leads or returns.",
    `Required JSON keys: {"heroHighlight":{"headline":string,"summary":string,"signalKind":"opportunity"|"competitor"|"trend","sourceLabel":string,"sourceUrl":string,"observedAt":string,"followUpPrompt":string},"suggestions":[{"id":string,"title":string,"rationale":string,"horizon":"now"|"this_week"|"watch","relatedUrls":string[]}],"todos":[{"title":string,"rationale":string,"priority":"high"|"medium"|"low","evidenceUrls":string[]}]}`,
    "Include at least one supporting URL from the supplied signals for each suggestion and task. Use an empty list of actions when no action is justified.",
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
    const rawHero = (parsed.heroHighlight ?? {}) as Partial<BriefSnapshot["heroHighlight"]>;
    const heroHighlight = {
      ...rawHero,
      headline: cleanTruncate(String(rawHero.headline ?? ""), 180),
      summary: cleanTruncate(String(rawHero.summary ?? ""), 500),
      followUpPrompt: cleanTruncate(String(rawHero.followUpPrompt ?? ""), 400),
    } as BriefSnapshot["heroHighlight"];
    const candidate: BriefSnapshot = {
      briefDate,
      origin: input.origin,
      heroHighlight,
      scanReceipt: receipt,
      evidenceGaps,
      trendSeries: fallback.snapshot.trendSeries,
      newsHighlights: fallback.snapshot.newsHighlights,
      suggestions: Array.isArray(parsed.suggestions)
        ? (parsed.suggestions as BriefSuggestion[]).slice(0, 4).map((suggestion) => ({
            ...suggestion,
            title: cleanTruncate(String(suggestion?.title ?? ""), 240),
            rationale: cleanTruncate(String(suggestion?.rationale ?? ""), 500),
          }))
        : fallback.snapshot.suggestions,
      generatedAt: new Date().toISOString(),
    };
    const cited = evidence.find((signal) => signal.url === candidate.heroHighlight?.sourceUrl);
    if (
      !isBriefSnapshot(candidate) ||
      !cited ||
      candidate.suggestions.some((s) => !hasCitations(s.relatedUrls))
    ) {
      if (reserved && input.quotaBucket) {
        await refundBucketQuota(input.quotaBucket, input.workspaceId).catch(() => {});
      }
      return { ...fallback, usedLlm: false };
    }
    candidate.heroHighlight.sourceLabel = cited.sourceLabel;
    candidate.heroHighlight.observedAt = cited.publishedAt || briefDate;
    const todos = Array.isArray(parsed.todos)
      ? (parsed.todos as Array<Record<string, unknown>>)
          .filter((t) => typeof t?.title === "string" && t.title.trim())
          .slice(0, 3)
          .map((t) => {
            if (!hasCitations(t.evidenceUrls)) throw new Error("Missing task evidence");
            const title = cleanTruncate(String(t.title), 240);
            if (!title) throw new Error("Missing task title");
            return {
              title,
              rationale:
                typeof t.rationale === "string" ? cleanTruncate(t.rationale, 500) : "",
              priority: (["high", "medium", "low"].includes(String(t.priority))
                ? String(t.priority)
                : "medium") as TodoPriority,
              evidenceUrls: [...new Set(t.evidenceUrls)],
            };
          })
      : fallback.suggestedTodos;
    return {
      snapshot: candidate,
      suggestedTodos: todos,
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
  [
    /\b(ga4|google\s*analytics|ads\s*manager|dashboard|conversion|roas|revenue)\b|ยอดขายจริง|หลังบ้าน/i,
    "analytics",
  ],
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
  if (input.uncertain && kinds.size === 0) {
    kinds.add("meta_ads");
    kinds.add("tiktok_ads");
    for (const saved of input.authChannels ?? []) {
      if (saved?.kind) kinds.add(saved.kind);
    }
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
