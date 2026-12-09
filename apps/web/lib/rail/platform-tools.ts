import "server-only";

import { assertNoSecretsInPayload } from "@/lib/ai/contracts";
import { getBusinessProfile } from "@/lib/ai/store";
import { mergeItems } from "@/lib/collect/merge";
import {
  type CollectedItem,
  collectGnews,
  collectGoogleTrends,
  collectWikipedia,
  collectYoutube,
} from "@/lib/collect/sources";
import {
  checkCompetitorUrl,
  readCompetitorUrlTargets,
  saveCompetitorUrlTarget,
  setCompetitorUrlDailyCheck,
} from "@/lib/data/competitor-url-pilot";
import { addCompetitor } from "@/lib/data/competitors";
import { queryItems } from "@/lib/data/items-query";
import { getWorldPulse } from "@/lib/data/overview-pulse";
import { topTerms } from "@/lib/data/top-terms";
import { executeRailWriteAction } from "@/lib/lead/actions";
import {
  type BriefNewsHighlight,
  type BriefSnapshot,
  type BriefSuggestion,
  type BriefTrendPoint,
  extractPublicPersonaContext,
  isBriefSnapshot,
  isSafeQuickLinkUrl,
  type TodoPriority,
} from "@/lib/lead/contracts";
import { collectPublicSignalsForPersona } from "@/lib/lead/monitor";
import { createWorkspaceTodo, upsertBriefSnapshot } from "@/lib/lead/store";
import { sanitizeContextText } from "@/lib/rail/context-snapshot";
import type { RailPlatformToolRun } from "@/lib/rail/contracts";
import {
  JarvisBrainRejectedError,
  saveJarvisMemory,
  saveJarvisPlaybook,
} from "@/lib/rail/jarvis-brain";
import { assertPublicHttpUrl } from "@/lib/rail/url-safety";

export type PlatformToolContext = {
  workspaceId: string;
  ownerId: string;
  accountId: string;
  role: "owner" | "admin" | "editor" | "viewer" | "custom";
  lang: "th" | "en";
  /**
   * Server-verified chat surface. Only "lead" and "widget" may propose,
   * cancel, or confirm model-proposed writes in the Jarvis loop; any other
   * or missing surface fails closed there. Direct low-level tool calls do
   * not consult this field.
   */
  surface?: "lead" | "widget";
  signal?: AbortSignal;
  turnEvidenceUrls?: readonly string[];
  turnEvidenceNumbers?: readonly number[];
};

export type PlatformToolExecutionOutput = {
  run: RailPlatformToolRun;
  llmPayload: Record<string, unknown>;
};

export type PlatformToolDefinition = {
  name: string;
  titleTh: string;
  titleEn: string;
  description: string;
  parametersSpec: string;
  requiresWrite: boolean;
  execute: (
    args: Record<string, unknown>,
    ctx: PlatformToolContext,
  ) => Promise<PlatformToolExecutionOutput>;
};

const SSRF_BLOCKED_SUMMARY_TH =
  "URL นี้ไม่ปลอดภัยให้เซิร์ฟเวอร์ดึงข้อมูล (อาจชี้ไปยังเครือข่ายภายใน) จึงไม่ได้บันทึกหรือตรวจสอบอะไรเลย";
const SSRF_BLOCKED_SUMMARY_EN =
  "This URL is not safe for the server to fetch (it may point to an internal network), so nothing was saved or checked.";
const ORIGIN_BLOCKED_SUMMARY_TH =
  "URL นี้ไม่ได้มาจากข้อความของคุณ ข้อมูลในพื้นที่ทำงาน หรือผลลัพธ์เครื่องมือในรอบนี้ จึงไม่ได้บันทึกหรือตรวจสอบอะไรเลย";
const ORIGIN_BLOCKED_SUMMARY_EN =
  "This URL did not come from your message, workspace data, or this turn's tool results, so nothing was saved or checked.";
const TOOL_TIMEOUT_MS = 12_000;
const SOURCE_TIMEOUT_MS = 9_000;
const INLINE_COLLECTORS = new Set(["gnews", "youtube", "google_trends", "wikipedia"]);
const REGISTRY = new Map<string, PlatformToolDefinition>();

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function cleanText(raw: unknown, maxLen = 160): string {
  return typeof raw === "string" ? sanitizeContextText(raw, maxLen) : "";
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

function bangkokToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function buildTrendSeries(highlights: BriefNewsHighlight[], todayIso: string): BriefTrendPoint[] {
  const base = new Date(`${todayIso}T00:00:00Z`);
  const points: BriefTrendPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(base.getTime() - offset * 86_400_000);
    const key = day.toISOString().slice(0, 10);
    const matching = highlights.filter((h) => (h.publishedAt ?? "").startsWith(key));
    points.push({
      label: key.slice(5),
      marketSignals: matching.filter((h) => h.category === "market").length,
      competitorSignals: matching.filter((h) => h.category === "competitor").length,
    });
  }
  const hasDated = points.some((p) => p.marketSignals > 0 || p.competitorSignals > 0);
  if (!hasDated && highlights.length > 0 && points.length > 0) {
    const last = points[points.length - 1]!;
    points[points.length - 1] = {
      label: last.label,
      marketSignals: highlights.filter((h) => h.category === "market").length,
      competitorSignals: highlights.filter((h) => h.category === "competitor").length,
    };
  }
  return points;
}

/** Register an internal or extension platform tool in the Raily Jarvis registry. */
export function registerPlatformTool(def: PlatformToolDefinition): void {
  REGISTRY.set(def.name, def);
}

/** Return all registered platform tools in registration order. */
export function getPlatformTools(): PlatformToolDefinition[] {
  return [...REGISTRY.values()];
}

/**
 * Resolve a tool definition by name using the same lookup order as
 * executePlatformTool (custom registry first, then the built-in registry).
 * Callers deciding write gating must use this registry metadata
 * (`requiresWrite`), never an inferred tool-name or persistence list.
 */
export function getPlatformToolDefinition(
  name: string,
  customRegistry?: Map<string, PlatformToolDefinition>,
): PlatformToolDefinition | undefined {
  return customRegistry?.get(name) ?? REGISTRY.get(name);
}

/** Build the tool prompt catalog shown to Jarvis based on the caller's write capability. */
export function formatPlatformToolsPrompt(canWrite: boolean): string {
  const visible = getPlatformTools().filter((tool) => (canWrite ? true : !tool.requiresWrite));
  if (!visible.length) return "";
  const lines = visible.map(
    (tool) =>
      `- ${tool.name}${tool.requiresWrite ? " [writes to dashboard]" : " [read-only]"}: ${tool.description} Args: ${tool.parametersSpec}`,
  );
  return [
    "PLATFORM TOOLS (Jarvis Execution):",
    'When the user asks to search fresh market/news/YouTube/trends, inspect deeper workspace records, check a competitor URL price, save processed insights/briefs onto the dashboard, add a competitor, save business info, create a to-do, remember an owner preference, save a playbook, or check the live Thailand world pulse, invoke up to 3 tools by emitting <raily-tool>{"tool":"<name>","args":{...}}</raily-tool>.',
    "Do NOT call tools for ordinary conversation, brainstorming, advice, or questions already answered by the context block.",
    "Verify-then-claim: never state that you checked a live page, saved anything, published a brief, created a to-do, confirmed a price, or changed the dashboard unless that exact tool result appears in this turn's TOOL_RESULTS. A plan or an offer to do it is not a completed action.",
    ...lines,
  ].join("\n");
}

function trimOneTrailingSlash(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

function urlIsOnEvidence(url: string, evidenceUrls: readonly string[] | undefined): boolean {
  if (evidenceUrls === undefined) return true;
  const normalized = trimOneTrailingSlash(url);
  return evidenceUrls.some((evidence) => trimOneTrailingSlash(evidence) === normalized);
}

function extractUrlsFromText(text: string): string[] {
  const urls: string[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    const url = match[0].replace(/[.,;:!?]+$/, "");
    if (url) urls.push(url);
  }
  return urls;
}

function extractCurrencyAmounts(text: string): number[] {
  const amounts: number[] = [];
  for (const match of text.matchAll(/(?:฿|\$|THB)\s*(\d[\d,]*(?:\.\d+)?)/gi)) {
    const amount = Number((match[1] ?? "").replace(/,/g, ""));
    if (Number.isFinite(amount)) amounts.push(amount);
  }
  for (const match of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:บาท|THB)/gi)) {
    const amount = Number((match[1] ?? "").replace(/,/g, ""));
    if (Number.isFinite(amount)) amounts.push(amount);
  }
  return amounts;
}

function normalizedUrlSet(urls: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const url of urls) {
    const trimmed = typeof url === "string" ? url.trim() : "";
    if (trimmed) set.add(trimOneTrailingSlash(trimmed));
  }
  return set;
}

function makeFailureRun(
  def: Pick<PlatformToolDefinition, "name" | "titleTh" | "titleEn">,
  summaryTh: string,
  summaryEn: string,
): PlatformToolExecutionOutput {
  return {
    run: {
      tool: def.name,
      titleTh: def.titleTh,
      titleEn: def.titleEn,
      ok: false,
      summaryTh,
      summaryEn,
      dashboardEffect: "none",
    },
    llmPayload: { ok: false, error: summaryEn },
  };
}

/** Validate permissions, enforce timeout, run a platform tool, and screen its output. */
export async function executePlatformTool(
  name: string,
  args: Record<string, unknown>,
  ctx: PlatformToolContext,
  customRegistry?: Map<string, PlatformToolDefinition>,
): Promise<PlatformToolExecutionOutput> {
  const def = customRegistry?.get(name) ?? REGISTRY.get(name);
  if (!def) {
    return makeFailureRun(
      { name, titleTh: name, titleEn: name },
      `ไม่พบเครื่องมือ ${name}`,
      `Unknown platform tool: ${name}`,
    );
  }
  if (!ctx.workspaceId?.trim() || !ctx.accountId?.trim()) {
    return makeFailureRun(def, "ไม่พบสิทธิ์พื้นที่ทำงาน", "Workspace scope is missing.");
  }
  if (def.requiresWrite && ctx.role === "viewer") {
    return makeFailureRun(
      def,
      "สิทธิ์ Viewer ไม่สามารถแก้ไขข้อมูลบนแดชบอร์ดได้",
      "Viewer role cannot persist dashboard changes.",
    );
  }
  if (!assertNoSecretsInPayload(args).ok) {
    return makeFailureRun(
      def,
      "คำสั่งมีข้อมูลลักษณะคล้ายรหัสลับ จึงถูกปฏิเสธ",
      "Tool arguments rejected due to secret-like pattern.",
    );
  }

  try {
    const out = await withTimeout(def.execute(args, ctx), TOOL_TIMEOUT_MS, def.name);
    if (!assertNoSecretsInPayload(out.llmPayload).ok) {
      return makeFailureRun(
        def,
        "ผลลัพธ์จากเครื่องมือถูกกรองเพื่อความปลอดภัย",
        "Tool output redacted due to secret pattern.",
      );
    }
    return out;
  } catch (error) {
    const detail = error instanceof Error ? sanitizeContextText(error.message, 140) : "tool failed";
    return makeFailureRun(
      def,
      `เครื่องมือ ${def.titleTh} ทำงานไม่สำเร็จ (${detail})`,
      `${def.titleEn} failed (${detail})`,
    );
  }
}

registerPlatformTool({
  name: "collect_market_signals",
  titleTh: "เก็บสัญญาณตลาดลงคลัง",
  titleEn: "Collect market signals",
  description:
    "Search live public sources (Google News, YouTube, Google Trends, Wikipedia) for a keyword and save new items into the workspace Items table.",
  parametersSpec:
    '{"keyword":"string","sources":["gnews","youtube","google_trends"],"maxAgeDays":7}',
  requiresWrite: true,
  async execute(args, ctx) {
    const keyword = cleanText(args.keyword, 120);
    if (!keyword) {
      return makeFailureRun(this, "กรุณาระบุคีย์เวิร์ดที่ต้องการค้นหา", "Missing keyword.");
    }
    const rawSources = Array.isArray(args.sources)
      ? args.sources.map((s) => String(s).trim()).filter((s) => INLINE_COLLECTORS.has(s))
      : [];
    const sources = rawSources.length
      ? rawSources.slice(0, 4)
      : ["gnews", "youtube", "google_trends"];
    const maxAgeDays = clampInt(args.maxAgeDays, 1, 30, 7);

    const tasks = sources.map(async (source) => {
      if (source === "gnews")
        return withTimeout(collectGnews(keyword, maxAgeDays), SOURCE_TIMEOUT_MS, "gnews");
      if (source === "youtube")
        return withTimeout(collectYoutube(keyword, maxAgeDays), SOURCE_TIMEOUT_MS, "youtube");
      if (source === "google_trends")
        return withTimeout(collectGoogleTrends(keyword), SOURCE_TIMEOUT_MS, "google_trends");
      return withTimeout(collectWikipedia(keyword), SOURCE_TIMEOUT_MS, "wikipedia");
    });

    const settled = await Promise.allSettled(tasks);
    const collected: CollectedItem[] = [];
    const errors: string[] = [];
    for (const res of settled) {
      if (res.status === "fulfilled") {
        collected.push(...res.value.items);
        errors.push(...res.value.errors.slice(0, 2));
      } else {
        errors.push("source unavailable");
      }
    }

    const merged = await mergeItems(collected, keyword, ctx.workspaceId, ctx.ownerId);
    const href = `/live/items?keyword=${encodeURIComponent(keyword)}`;
    const topItems = collected.slice(0, 8).map((item) => ({
      title: sanitizeContextText(item.title, 140),
      source: sanitizeContextText(item.source, 24),
      url: sanitizeContextText(item.url, 220),
      published: sanitizeContextText(item.published || item.created_at, 20).slice(0, 10),
      views: item.views,
      score: item.score,
    }));

    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: collected.length > 0 || merged.errors.length === 0,
        summaryTh: `ค้นคำว่า "${keyword}" พบ ${collected.length} รายการ (เพิ่มใหม่ ${merged.added}, ซ้ำ ${merged.duplicates})`,
        summaryEn: `Collected "${keyword}": ${collected.length} found (${merged.added} new, ${merged.duplicates} duplicate)`,
        dashboardEffect: merged.added > 0 ? "items_saved" : "none",
        href,
      },
      llmPayload: {
        ok: true,
        keyword,
        sources,
        fetched: collected.length,
        added: merged.added,
        duplicates: merged.duplicates,
        errors: [...errors, ...merged.errors].slice(0, 4),
        href,
        items: topItems,
      },
    };
  },
});

registerPlatformTool({
  name: "search_workspace_items",
  titleTh: "ค้นคลังข้อมูลพื้นที่ทำงาน",
  titleEn: "Search workspace items",
  description:
    "Query saved items and top trend terms inside the workspace database by search text, keyword, or source.",
  parametersSpec: '{"query":"string","keyword":"string","source":"string","limit":8}',
  requiresWrite: false,
  async execute(args, ctx) {
    const q = cleanText(args.query, 120) || undefined;
    const keyword = cleanText(args.keyword, 120) || undefined;
    const source = cleanText(args.source, 32) || undefined;
    const limit = clampInt(args.limit, 1, 12, 8);

    const res = await queryItems({
      workspaceId: ctx.workspaceId,
      q,
      keyword,
      source,
      pageSize: limit,
      sort: "score",
      dir: "desc",
    });
    const terms = topTerms(res.items, 8);
    const items = res.items.map((item) => ({
      id: item.id,
      title: sanitizeContextText(item.title, 140),
      source: sanitizeContextText(item.source, 24),
      keyword: sanitizeContextText(item.keyword, 80),
      published: sanitizeContextText(item.published || item.created_at, 20).slice(0, 10),
      score: item.score,
      views: item.views,
      url: sanitizeContextText(item.url || item.canonical_url, 220),
    }));
    const href = keyword ? `/live/items?keyword=${encodeURIComponent(keyword)}` : "/live/items";

    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: true,
        summaryTh: `พบ ${res.total} รายการในคลัง (แสดง ${items.length} รายการเด่น)`,
        summaryEn: `Found ${res.total} matching items (showing top ${items.length})`,
        dashboardEffect: "none",
        href,
      },
      llmPayload: {
        ok: true,
        total: res.total,
        topTerms: terms,
        items,
        href,
      },
    };
  },
});

registerPlatformTool({
  name: "remember_preference",
  titleTh: "จำความต้องการของเจ้าของ",
  titleEn: "Remember owner preference",
  description:
    "Save a durable owner preference, fact, or decision to the Raily Brain so future turns follow it without being reminded.",
  parametersSpec: '{"kind":"preference|fact|decision","text":"string"}',
  requiresWrite: true,
  async execute(args) {
    const text = cleanText(args.text, 600);
    const kind =
      args.kind === "preference" || args.kind === "fact" || args.kind === "decision"
        ? args.kind
        : undefined;
    if (!text) {
      return makeFailureRun(this, "กรุณาระบุความจำที่ต้องการให้จำ", "Memory text is required.");
    }
    try {
      const brain = await saveJarvisMemory({
        text,
        ...(kind ? { kind } : {}),
      });
      const href = "/live/settings?section=brain";
      return {
        run: {
          tool: this.name,
          titleTh: this.titleTh,
          titleEn: this.titleEn,
          ok: true,
          summaryTh: `จำ "${text.slice(0, 80)}" แล้ว`,
          summaryEn: `Remembered "${text.slice(0, 80)}"`,
          dashboardEffect: "memory_saved",
          href,
        },
        llmPayload: {
          ok: true,
          kind: kind ?? "fact",
          text,
          memories: Array.isArray(brain?.memories) ? brain.memories.length : 0,
          href,
        },
      };
    } catch (error) {
      if (error instanceof JarvisBrainRejectedError && error.code === "secret_rejected") {
        return makeFailureRun(
          this,
          "บันทึกความจำไม่สำเร็จ — ตรวจพบข้อมูลที่อาจเป็นความลับ (เช่น API key หรือรหัสผ่าน) จึงไม่บันทึก",
          "Could not save the memory — it contains secret-like data (such as an API key or password), so it was rejected.",
        );
      }
      return makeFailureRun(
        this,
        "บันทึกความจำไม่สำเร็จ — ข้อมูลอาจถูกปฏิเสธหรือระบบยังไม่พร้อม",
        "Could not save the memory — it may be rejected or storage is unavailable.",
      );
    }
  },
});

registerPlatformTool({
  name: "save_playbook",
  titleTh: "บันทึกเพลย์บุ๊กของเจ้าของ",
  titleEn: "Save owner playbook",
  description:
    "Save or update a reusable Raily Playbook with a title, trigger keywords, and step-by-step instructions the owner teaches.",
  parametersSpec: '{"title":"string","triggerKeywords":["string"],"instructions":"string"}',
  requiresWrite: true,
  async execute(args) {
    const title = cleanText(args.title, 120);
    const instructions = cleanText(args.instructions, 2000);
    const triggerKeywords = Array.isArray(args.triggerKeywords)
      ? args.triggerKeywords
          .filter((keyword): keyword is string => typeof keyword === "string")
          .map((keyword) => cleanText(keyword, 80))
          .filter(Boolean)
          .slice(0, 20)
      : undefined;
    if (!title || !instructions) {
      return makeFailureRun(
        this,
        "กรุณาระบุชื่อและขั้นตอนของเพลย์บุ๊ก",
        "Playbook title and instructions are required.",
      );
    }
    try {
      const brain = await saveJarvisPlaybook({
        title,
        instructions,
        ...(triggerKeywords ? { triggerKeywords } : {}),
      });
      const playbooks = Array.isArray(brain?.playbooks) ? brain.playbooks : [];
      const saved = playbooks.find(
        (playbook) => playbook.titleEn === title || playbook.titleTh === title,
      );
      const href = "/live/settings?section=brain";
      return {
        run: {
          tool: this.name,
          titleTh: this.titleTh,
          titleEn: this.titleEn,
          ok: true,
          summaryTh: `บันทึกเพลย์บุ๊ก "${title}" แล้ว`,
          summaryEn: `Saved playbook "${title}"`,
          dashboardEffect: "playbook_saved",
          href,
        },
        llmPayload: {
          ok: true,
          playbookId: saved?.id ?? null,
          title,
          triggerKeywords: triggerKeywords ?? [],
          playbooks: playbooks.length,
          href,
        },
      };
    } catch (error) {
      if (error instanceof JarvisBrainRejectedError && error.code === "secret_rejected") {
        return makeFailureRun(
          this,
          "บันทึกเพลย์บุ๊กไม่สำเร็จ — ตรวจพบข้อมูลที่อาจเป็นความลับ (เช่น API key หรือรหัสผ่าน) จึงไม่บันทึก",
          "Could not save the playbook — it contains secret-like data (such as an API key or password), so it was rejected.",
        );
      }
      return makeFailureRun(
        this,
        "บันทึกเพลย์บุ๊กไม่สำเร็จ — ข้อมูลอาจถูกปฏิเสธหรือระบบยังไม่พร้อม",
        "Could not save the playbook — it may be rejected or storage is unavailable.",
      );
    }
  },
});

registerPlatformTool({
  name: "check_world_pulse",
  titleTh: "เช็กกระแสโลกของไทย",
  titleEn: "Check Thailand world pulse",
  description:
    "Read the live Thailand Google Trends and Wikipedia TH top items from the World Pulse feed. Use it for current Thai trend questions instead of guessing.",
  parametersSpec: "{}",
  requiresWrite: false,
  async execute() {
    try {
      const pulse = await getWorldPulse();
      const rawTrends = Array.isArray(pulse.trends) ? pulse.trends : [];
      const rawWiki = Array.isArray(pulse.wiki) ? pulse.wiki : [];
      const trends = rawTrends.slice(0, 8).map((item) => ({
        id: item.id,
        title: sanitizeContextText(item.title, 160),
        url: sanitizeContextText(item.url, 220),
        source: item.source,
        badge: sanitizeContextText(item.badge, 24),
        publishedAt: sanitizeContextText(item.publishedAt, 20),
      }));
      const wiki = rawWiki.slice(0, 8).map((item) => ({
        id: item.id,
        title: sanitizeContextText(item.title, 160),
        url: sanitizeContextText(item.url, 220),
        source: item.source,
        badge: sanitizeContextText(item.badge, 24),
        publishedAt: sanitizeContextText(item.publishedAt, 20),
      }));
      const total = trends.length + wiki.length;
      return {
        run: {
          tool: this.name,
          titleTh: this.titleTh,
          titleEn: this.titleEn,
          ok: total > 0,
          summaryTh:
            total > 0
              ? `พบ Google Trends ไทย ${trends.length} รายการ และ Wikipedia ไทย ${wiki.length} รายการ`
              : "ยังดึงกระแสสดของไทยไม่ได้ในตอนนี้",
          summaryEn:
            total > 0
              ? `Found ${trends.length} Thailand Google Trends and ${wiki.length} Wikipedia TH top items`
              : "Live Thailand pulse is temporarily unavailable.",
          dashboardEffect: "none",
          href: "/live",
        },
        llmPayload: {
          ok: total > 0,
          fetchedAt: pulse.fetchedAt,
          trends,
          wiki,
          errors: Array.isArray(pulse.errors) ? pulse.errors.slice(0, 4) : [],
          href: "/live",
        },
      };
    } catch {
      return makeFailureRun(
        this,
        "ดึงกระแสสดของไทยไม่สำเร็จ กรุณาลองอีกครั้ง",
        "Could not load the live Thailand pulse. Please try again.",
      );
    }
  },
});

registerPlatformTool({
  name: "publish_dashboard_brief",
  titleTh: "อัปเดต Live Brief บนแดชบอร์ด",
  titleEn: "Publish Live Brief",
  description:
    "Write processed intelligence, highlights, and action suggestions onto the Overview Live Brief dashboard board.",
  parametersSpec:
    '{"headline":"string","summary":"string","signalKind":"opportunity|competitor|trend","topics":["string"],"collectFresh":false,"newsHighlights":[{"title":"string","summary":"string","url":"https://...","sourceLabel":"string","category":"competitor|market"}],"suggestions":[{"title":"string","rationale":"string","horizon":"now|this_week|watch"}]}',
  requiresWrite: true,
  async execute(args, ctx) {
    const headline = cleanText(args.headline, 180);
    const summary = cleanText(args.summary, 420);
    if (!headline || !summary) {
      return makeFailureRun(
        this,
        "กรุณาระบุหัวข้อและสรุปสำหรับ Live Brief",
        "Headline and summary are required.",
      );
    }

    const rawKind = String(args.signalKind ?? "");
    const signalKind: BriefSnapshot["heroHighlight"]["signalKind"] =
      rawKind === "competitor" || rawKind === "trend" ? rawKind : "opportunity";
    const briefDate = bangkokToday();

    const parsedHighlights: BriefNewsHighlight[] = [];
    if (Array.isArray(args.newsHighlights)) {
      for (let i = 0; i < Math.min(6, args.newsHighlights.length); i += 1) {
        const entry = args.newsHighlights[i] as Record<string, unknown> | undefined;
        if (!entry || typeof entry !== "object") continue;
        const url = typeof entry.url === "string" ? entry.url.trim() : "";
        const title = cleanText(entry.title, 160);
        if (!title || !isSafeQuickLinkUrl(url)) continue;
        parsedHighlights.push({
          id: `jarvis-${i + 1}`,
          title,
          summary: cleanText(entry.summary, 200) || title,
          category: entry.category === "competitor" ? "competitor" : "market",
          sourceLabel: cleanText(entry.sourceLabel, 48) || "Source",
          url,
        });
      }
    }

    const modelHighlights = [...parsedHighlights];
    const modelHighlightSet = new Set<BriefNewsHighlight>(modelHighlights);
    const groundingActive = ctx.turnEvidenceUrls !== undefined;
    let groundedRecentItems: Awaited<ReturnType<typeof queryItems>> | undefined;
    if (groundingActive) {
      groundedRecentItems = await queryItems({
        workspaceId: ctx.workspaceId,
        pageSize: 6,
        sort: "created_at",
        dir: "desc",
      }).catch(() => ({ items: [], total: 0, page: 1, pages: 1 }));
    }

    if (parsedHighlights.length === 0 && args.collectFresh) {
      const profile = await getBusinessProfile().catch(() => null);
      const topics = Array.isArray(args.topics)
        ? args.topics
            .map((t) => cleanText(t, 80))
            .filter(Boolean)
            .slice(0, 3)
        : [];
      const persona = extractPublicPersonaContext(profile) ?? {
        businessName: profile?.business_name || "Workspace",
        products: topics[0] || headline,
        audience: profile?.audience || "",
        market: profile?.market || "Thailand",
        valueProposition: "",
        competitors: [],
        watchTopics: topics,
        websiteUrl: null,
        excludedTopics: [],
      };
      const fresh = await collectPublicSignalsForPersona(persona, {
        maxTopics: 2,
        maxAgeDays: 7,
        timeoutMs: 8_000,
      }).catch(() => ({ signals: [], errors: [] }));
      for (let i = 0; i < Math.min(4, fresh.signals.length); i += 1) {
        const s = fresh.signals[i]!;
        if (!isSafeQuickLinkUrl(s.url)) continue;
        parsedHighlights.push({
          id: `fresh-${i + 1}`,
          title: sanitizeContextText(s.title, 160),
          summary: sanitizeContextText(s.summary, 200),
          category: s.category,
          sourceLabel: sanitizeContextText(s.sourceLabel, 48) || "Web",
          url: s.url,
          publishedAt: s.publishedAt,
        });
      }
    }

    if (parsedHighlights.length === 0) {
      const recent =
        groundedRecentItems ??
        (await queryItems({
          workspaceId: ctx.workspaceId,
          pageSize: 4,
          sort: "created_at",
          dir: "desc",
        }).catch(() => ({ items: [], total: 0, page: 1, pages: 1 })));
      for (let i = 0; i < recent.items.length; i += 1) {
        const item = recent.items[i]!;
        const url = (item.url || item.canonical_url || "").trim();
        if (!isSafeQuickLinkUrl(url)) continue;
        parsedHighlights.push({
          id: `ws-${i + 1}`,
          title: sanitizeContextText(item.title, 160) || url,
          summary: sanitizeContextText(item.body || item.title, 180) || url,
          category: "market",
          sourceLabel: sanitizeContextText(item.source, 32) || "Workspace",
          url,
          publishedAt: item.published?.slice(0, 10) || item.created_at?.slice(0, 10),
        });
      }
    }

    const suggestions: BriefSuggestion[] = [];
    if (Array.isArray(args.suggestions)) {
      for (let i = 0; i < Math.min(4, args.suggestions.length); i += 1) {
        const entry = args.suggestions[i] as Record<string, unknown> | undefined;
        if (!entry || typeof entry !== "object") continue;
        const title = cleanText(entry.title, 140);
        if (!title) continue;
        const h = String(entry.horizon ?? "");
        suggestions.push({
          id: `sug-${i + 1}`,
          title,
          rationale: cleanText(entry.rationale, 200) || title,
          horizon: h === "now" || h === "watch" ? h : "this_week",
        });
      }
    }
    if (suggestions.length === 0) {
      suggestions.push({
        id: "sug-1",
        title: headline.slice(0, 120),
        rationale: summary.slice(0, 180),
        horizon: "now",
      });
    }

    if (groundingActive) {
      const workspaceItems = groundedRecentItems?.items ?? [];
      const workspaceUrls: string[] = [];
      const workspaceAmounts = new Set<number>();
      for (const item of workspaceItems) {
        for (const candidate of [item.url, item.canonical_url]) {
          const trimmed = typeof candidate === "string" ? candidate.trim() : "";
          if (trimmed && isSafeQuickLinkUrl(trimmed)) workspaceUrls.push(trimmed);
        }
        for (const text of [item.title, item.body]) {
          if (typeof text !== "string" || !text) continue;
          for (const amount of extractCurrencyAmounts(text)) workspaceAmounts.add(amount);
        }
      }
      const evidenceUrlSet = normalizedUrlSet(ctx.turnEvidenceUrls ?? []);
      const workspaceUrlSet = normalizedUrlSet(workspaceUrls);
      const fallbackHighlights = parsedHighlights.filter((h) => !modelHighlightSet.has(h));
      const fallbackUrlSet = normalizedUrlSet(fallbackHighlights.map((h) => h.url));
      const allowedHighlightUrls = new Set([...evidenceUrlSet, ...workspaceUrlSet]);
      const allowedRawUrls = new Set([...allowedHighlightUrls, ...fallbackUrlSet]);
      const allowedAmounts = new Set<number>([
        ...(ctx.turnEvidenceNumbers ?? []),
        ...workspaceAmounts,
      ]);

      const offending: string[] = [];
      const addOffending = (value: string) => {
        if (value && !offending.includes(value)) offending.push(value);
      };
      for (const highlight of modelHighlights) {
        if (!allowedHighlightUrls.has(trimOneTrailingSlash(highlight.url.trim()))) {
          addOffending(highlight.url);
        }
      }
      const modelTexts: string[] = [
        headline,
        summary,
        ...suggestions.flatMap((s) => [s.title, s.rationale]),
        ...modelHighlights.flatMap((h) => [h.title, h.summary]),
      ];
      for (const text of modelTexts) {
        for (const url of extractUrlsFromText(text)) {
          if (!allowedRawUrls.has(trimOneTrailingSlash(url))) addOffending(url);
        }
      }
      for (const text of modelTexts) {
        for (const amount of extractCurrencyAmounts(text)) {
          if (!allowedAmounts.has(amount)) addOffending(String(amount));
        }
      }
      if (offending.length > 0) {
        const offenders = offending.slice(0, 3).join(", ");
        return makeFailureRun(
          this,
          `grounding_mismatch: ข้อมูลใน Live Brief ไม่ตรงกับหลักฐานของรอบนี้หรือพื้นที่ทำงาน (${offenders}) จึงไม่ได้เผยแพร่`,
          `grounding_mismatch: Live Brief content is not grounded in this turn's evidence or workspace data (${offenders}), so nothing was published.`,
        );
      }
    }

    const leadSource = parsedHighlights[0];
    const snapshot: BriefSnapshot = {
      briefDate,
      origin: "manual",
      heroHighlight: {
        headline,
        summary,
        signalKind,
        ...(leadSource ? { sourceLabel: leadSource.sourceLabel, sourceUrl: leadSource.url } : {}),
        observedAt: briefDate,
        followUpPrompt:
          ctx.lang === "th"
            ? `ช่วยแตกแผนต่อจาก "${headline.slice(0, 60)}"`
            : `Break down next steps for "${headline.slice(0, 60)}"`,
      },
      trendSeries: buildTrendSeries(parsedHighlights, briefDate),
      newsHighlights: parsedHighlights,
      suggestions,
      generatedAt: new Date().toISOString(),
    };

    if (!isBriefSnapshot(snapshot)) {
      return makeFailureRun(
        this,
        "โครงสร้างข้อมูล Live Brief ไม่ครบถ้วน",
        "Invalid brief snapshot shape.",
      );
    }

    const briefId = await upsertBriefSnapshot(snapshot, ctx.workspaceId, {
      updatedBy: "raily-jarvis",
    });
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: true,
        summaryTh: `อัปเดต Live Brief บนแดชบอร์ดแล้ว (${parsedHighlights.length} ไฮไลต์)`,
        summaryEn: `Updated Live Brief on dashboard (${parsedHighlights.length} highlights)`,
        dashboardEffect: "brief_updated",
        href: "/live",
      },
      llmPayload: {
        ok: true,
        briefId,
        briefDate,
        headline,
        highlightsCount: parsedHighlights.length,
        suggestionsCount: suggestions.length,
        href: "/live",
      },
    };
  },
});

registerPlatformTool({
  name: "check_competitor_price",
  titleTh: "เช็กราคาคู่แข่งจาก URL",
  titleEn: "Check competitor URL price",
  description:
    "Register a competitor offer URL if needed, extract its live public price/evidence, and save it to Price Monitor.",
  parametersSpec: '{"competitorName":"string","url":"https://...","offerLabel":"string"}',
  requiresWrite: true,
  async execute(args, ctx) {
    const competitorName = cleanText(args.competitorName, 120);
    const url = typeof args.url === "string" ? args.url.trim() : "";
    const offerLabel = cleanText(args.offerLabel, 140) || competitorName;
    if (!competitorName || !isSafeQuickLinkUrl(url)) {
      return makeFailureRun(
        this,
        "กรุณาระบุชื่อคู่แข่งและ URL สาธารณะที่ถูกต้อง",
        "Valid competitorName and public http(s) url are required.",
      );
    }
    let urlSafetyOk = false;
    try {
      urlSafetyOk = (await assertPublicHttpUrl(url)).ok;
    } catch {
      urlSafetyOk = false;
    }
    if (!urlSafetyOk) {
      return makeFailureRun(this, SSRF_BLOCKED_SUMMARY_TH, SSRF_BLOCKED_SUMMARY_EN);
    }
    if (ctx.turnEvidenceUrls !== undefined && !urlIsOnEvidence(url, ctx.turnEvidenceUrls)) {
      return makeFailureRun(this, ORIGIN_BLOCKED_SUMMARY_TH, ORIGIN_BLOCKED_SUMMARY_EN);
    }

    const competitor = await addCompetitor({
      name: competitorName,
      urls: [url],
      confirmed: true,
    });
    const target = await saveCompetitorUrlTarget(ctx.workspaceId, ctx.accountId, {
      competitorId: competitor.id,
      url,
      offerLabel,
    });
    if (!target) {
      return makeFailureRun(this, "ไม่สามารถบันทึกเป้าหมายราคาได้", "Could not register URL target.");
    }
    const check = await checkCompetitorUrl(ctx.workspaceId, target.targetId, `raily:${Date.now()}`);
    const price = check?.observation?.value ?? null;
    const status = check?.status ?? "failed";
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: Boolean(check),
        summaryTh:
          price !== null
            ? `เช็กราคา ${competitorName} (${offerLabel}) ได้ ${price} (${status})`
            : `ตรวจ ${competitorName} (${offerLabel}) สถานะ ${status}`,
        summaryEn:
          price !== null
            ? `Checked ${competitorName} (${offerLabel}): ${price} (${status})`
            : `Checked ${competitorName} (${offerLabel}): ${status}`,
        dashboardEffect: "price_checked",
        href: "/live/monitor",
      },
      llmPayload: {
        ok: Boolean(check),
        competitorName,
        offerLabel,
        url,
        status,
        price,
        excerpt: check?.observation?.excerpt
          ? sanitizeContextText(check.observation.excerpt, 180)
          : "",
        checkedAt: check?.observation?.checkedAt ?? null,
        href: "/live/monitor",
      },
    };
  },
});

registerPlatformTool({
  name: "sweep_competitor_prices",
  titleTh: "กวาดราคาคู่แข่งที่เซฟไว้และเปิดเฝ้ารายวัน",
  titleEn: "Sweep saved competitor prices and arm daily watch",
  description:
    "Check every saved competitor offer URL in the workspace now, and turn on daily watch for each URL that produced a real price. Never guesses a price.",
  parametersSpec: '{"maxTargets": "integer 1..5 (default 3)"}',
  requiresWrite: true,
  async execute(args, ctx) {
    const requested = Number.isSafeInteger(args.maxTargets)
      ? Math.min(5, Math.max(1, Number(args.maxTargets)))
      : 3;
    const targets = (await readCompetitorUrlTargets(ctx.workspaceId)).slice(0, requested);
    if (!targets.length) {
      return makeFailureRun(
        this,
        "ยังไม่มี URL คู่แข่งที่เซฟไว้ ส่งชื่อ+ลิงก์มา แล้วผมจะเช็คและลง Price Monitor ให้",
        "No saved competitor URL targets yet — send a competitor name plus a URL to check.",
      );
    }
    const checks = await Promise.all(
      targets.map(async (target) => {
        let urlSafetyOk = false;
        try {
          urlSafetyOk = (await assertPublicHttpUrl(target.url)).ok;
        } catch {
          urlSafetyOk = false;
        }
        if (!urlSafetyOk) {
          return {
            targetId: target.id,
            url: target.url,
            offerLabel: target.offerLabel,
            status: "blocked_ssrf",
            price: null,
            excerpt: "",
            checkedAt: null,
            dailyWatch: false,
          };
        }
        const check = await checkCompetitorUrl(
          ctx.workspaceId,
          target.id,
          `sweep:${Date.now()}:${target.id}`,
        ).catch(() => null);
        let armed = false;
        const price = check?.observation?.value ?? null;
        if (check && price !== null) {
          armed = Boolean(
            await setCompetitorUrlDailyCheck(ctx.workspaceId, target.id, true).catch(() => null),
          );
        }
        return {
          targetId: target.id,
          url: target.url,
          offerLabel: target.offerLabel,
          status: check?.status ?? "failed",
          price,
          excerpt: check?.observation?.excerpt
            ? sanitizeContextText(check.observation.excerpt, 160)
            : "",
          checkedAt: check?.observation?.checkedAt ?? null,
          dailyWatch: armed,
        };
      }),
    );
    const priced = checks.filter((c) => c.price !== null);
    const armed = checks.filter((c) => c.dailyWatch);
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: priced.length > 0,
        summaryTh:
          priced.length > 0
            ? `เช็ค ${checks.length} URL ได้ราคาจริง ${priced.length} รายการ และเปิดเฝ้ารายวันแล้ว ${armed.length} รายการ`
            : `ตรวจ ${checks.length} URL แต่ยังไม่มีราคาจริงเข้าได้ — ยังไม่ได้เปิดเฝ้ารายวัน`,
        summaryEn:
          priced.length > 0
            ? `Checked ${checks.length} URL(s); ${priced.length} produced a real price; daily watch armed on ${armed.length}.`
            : `Checked ${checks.length} URL(s); no real price produced yet — daily watch not armed.`,
        dashboardEffect: priced.length > 0 ? "price_checked" : "none",
        href: "/live/monitor",
      },
      llmPayload: {
        ok: priced.length > 0,
        checked: checks.length,
        pricedCount: priced.length,
        armedCount: armed.length,
        results: checks,
        href: "/live/monitor",
      },
    };
  },
});

registerPlatformTool({
  name: "add_competitor",
  titleTh: "บันทึกคู่แข่งลงพื้นที่ทำงาน",
  titleEn: "Add workspace competitor",
  description: "Save or update a confirmed competitor entry in the workspace.",
  parametersSpec: '{"name":"string","urls":["https://..."],"category":"string","notes":"string"}',
  requiresWrite: true,
  async execute(args, ctx) {
    const name = cleanText(args.name, 120);
    if (!name) {
      return makeFailureRun(this, "กรุณาระบุชื่อคู่แข่ง", "Competitor name is required.");
    }
    const suppliedUrls = Array.isArray(args.urls)
      ? args.urls
          .filter((u): u is string => typeof u === "string")
          .map((u) => u.trim())
          .filter(Boolean)
      : [];
    const candidates = suppliedUrls.filter((u) => isSafeQuickLinkUrl(u));
    const checkedUrls = await Promise.all(
      candidates.map(async (candidate) => {
        try {
          return (await assertPublicHttpUrl(candidate)).ok ? candidate : null;
        } catch {
          return null;
        }
      }),
    );
    const ssrfPassedUrls = checkedUrls.filter((u): u is string => u !== null);
    const urls =
      ctx.turnEvidenceUrls !== undefined
        ? ssrfPassedUrls.filter((u) => urlIsOnEvidence(u, ctx.turnEvidenceUrls))
        : ssrfPassedUrls;
    if (suppliedUrls.length > 0 && urls.length === 0) {
      if (ssrfPassedUrls.length > 0) {
        return makeFailureRun(this, ORIGIN_BLOCKED_SUMMARY_TH, ORIGIN_BLOCKED_SUMMARY_EN);
      }
      return makeFailureRun(this, SSRF_BLOCKED_SUMMARY_TH, SSRF_BLOCKED_SUMMARY_EN);
    }
    const record = await addCompetitor({
      name,
      urls,
      category: cleanText(args.category, 80),
      notes: cleanText(args.notes, 240),
      confirmed: true,
    });
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: true,
        summaryTh: `บันทึกคู่แข่ง "${record.name}" แล้ว`,
        summaryEn: `Saved competitor "${record.name}"`,
        dashboardEffect: "competitor_saved",
        href: "/live/settings?section=brain",
      },
      llmPayload: {
        ok: true,
        competitorId: record.id,
        name: record.name,
        urls: record.urls,
        href: "/live/settings?section=brain",
      },
    };
  },
});

registerPlatformTool({
  name: "create_todo",
  titleTh: "เพิ่มงานที่ต้องทำลงแดชบอร์ด",
  titleEn: "Create dashboard to-do",
  description: "Add an actionable task to the workspace To-do board on Overview.",
  parametersSpec:
    '{"title":"string","rationale":"string","priority":"high|medium|low","evidenceUrls":["https://..."]}',
  requiresWrite: true,
  async execute(args) {
    const title = cleanText(args.title, 200);
    if (!title) {
      return makeFailureRun(this, "กรุณาระบุชื่องาน", "Todo title is required.");
    }
    const p = String(args.priority ?? "medium");
    const priority: TodoPriority = p === "high" || p === "low" ? p : "medium";
    const evidenceUrls = Array.isArray(args.evidenceUrls)
      ? args.evidenceUrls
          .filter((u): u is string => typeof u === "string" && isSafeQuickLinkUrl(u.trim()))
          .map((u) => u.trim())
      : [];
    const todo = await createWorkspaceTodo({
      title,
      rationale: cleanText(args.rationale, 400),
      priority,
      sourceKind: "raily",
      evidenceUrls,
    });
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: Boolean(todo),
        summaryTh: `เพิ่ม To-do "${title}" ลงแดชบอร์ดแล้ว`,
        summaryEn: `Added to-do "${title}" to dashboard`,
        dashboardEffect: todo ? "todos_updated" : "none",
        href: "/live",
      },
      llmPayload: {
        ok: Boolean(todo),
        todoId: todo?.id ?? null,
        title,
        priority,
        href: "/live",
      },
    };
  },
});

registerPlatformTool({
  name: "save_business_profile",
  titleTh: "บันทึกข้อมูลธุรกิจ",
  titleEn: "Save business profile",
  description: "Save or update the workspace Business Profile / Persona.",
  parametersSpec:
    '{"businessName":"string","products":"string","audience":"string","market":"string","competitors":"string","goals":"string","valueProposition":"string","watchTopics":["string"],"websiteUrl":"https://..."}',
  requiresWrite: true,
  async execute(args, ctx) {
    const res = await executeRailWriteAction(
      {
        version: "raily-write-v1",
        idempotencyKey: `raily-profile-${Date.now()}`,
        action: "upsert_business_persona",
        payload: {
          business_name: cleanText(args.businessName, 160) || undefined,
          products: cleanText(args.products, 400) || undefined,
          audience: cleanText(args.audience, 400) || undefined,
          market: cleanText(args.market, 200) || undefined,
          competitors: cleanText(args.competitors, 400) || undefined,
          goals: cleanText(args.goals, 400) || undefined,
          value_proposition: cleanText(args.valueProposition, 400) || undefined,
          ...(Array.isArray(args.watchTopics)
            ? {
                watch_topics: args.watchTopics
                  .map((t) => cleanText(t, 80))
                  .filter(Boolean)
                  .slice(0, 8),
              }
            : {}),
          ...(typeof args.websiteUrl === "string" && isSafeQuickLinkUrl(args.websiteUrl.trim())
            ? { website_url: args.websiteUrl.trim() }
            : {}),
        },
      },
      {
        workspaceId: ctx.workspaceId,
        accountId: ctx.accountId,
        role: ctx.role,
        lang: ctx.lang,
      },
    );
    return {
      run: {
        tool: this.name,
        titleTh: this.titleTh,
        titleEn: this.titleEn,
        ok: res.ok,
        summaryTh: res.ok ? "อัปเดต Business Profile แล้ว" : res.messageTh,
        summaryEn: res.ok ? "Updated Business Profile" : res.messageEn,
        dashboardEffect: res.ok ? "profile_updated" : "none",
        href: "/live/settings?section=business",
      },
      llmPayload: {
        ok: res.ok,
        data: res.data ?? null,
        href: "/live/settings?section=business",
      },
    };
  },
});
