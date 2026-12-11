import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/i18n/language-provider";
import type { BentoDayBucket } from "@/components/live/collection-activity";
import { CompetitorUrlPilot } from "@/components/live/competitor-url-pilot";
import { ContextBar } from "@/components/live/context-bar";
import { FetchStrip } from "@/components/live/fetch-strip";
import { GetStartedCard } from "@/components/live/get-started";
import { MarketCheck } from "@/components/live/market-check";
import { MorningBriefCard, MorningBriefCardFallback } from "@/components/live/morning-brief-card";
import { OverviewBento } from "@/components/live/overview-bento";
import {
  BentoSignalsKpi,
  BentoTopVideos,
  BentoTrendingKeywords,
} from "@/components/live/overview-brief";
import { OverviewControls, type ScopeRangeOption } from "@/components/live/overview-controls";
import { OverviewPulseBar } from "@/components/live/overview-pulse-bar";
import type { BentoCalendarDay, BentoNewsRow } from "@/components/live/overview-workbench";
import {
  WeeklyForecastCard,
  WeeklyForecastCardFallback,
} from "@/components/live/weekly-forecast-card";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { listAgentDevices } from "@/lib/agent/device-store";
import { listDevicesForSession } from "@/lib/agent/devices";
import { readBucketQuotaForDisplay as readBucketQuota } from "@/lib/ai/quota";
import { getBusinessProfile } from "@/lib/ai/store";
import { competitorTarget, discoverMarketCandidates } from "@/lib/analysis/market-candidates";
import { buildMarketPlan, marketScopeKey } from "@/lib/analysis/market-plan";
import { readCompetitorUrlTargets } from "@/lib/data/competitor-url-pilot";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { latestItemAt } from "@/lib/data/freshness";
import { getSourceStatus } from "@/lib/data/items-query";
import { getActiveJob, isDeviceOnline } from "@/lib/data/jobs";
import { getSummary, listProfiles } from "@/lib/data/live";
import { readLatestMarketBriefRun } from "@/lib/data/market-brief-runs";
import { readMarketCandidateDecisions } from "@/lib/data/market-decisions";
import { getWorldPulse } from "@/lib/data/overview-pulse";
import {
  computePriceWatchSummary,
  computeRisingTerms,
  computeWhatChanged,
  type SourceHealthSummary,
} from "@/lib/data/overview-pulse-core";
import { researchItemsHref } from "@/lib/data/research-links";
import { resolveScope } from "@/lib/data/scope";
import { getSearchSources } from "@/lib/data/search-sources";
import { canSearchSources, isInlineSource } from "@/lib/data/sources";
import { getStartProgress } from "@/lib/get-started";
import { type Lang, tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { slimFeedbackJob } from "@/lib/job-feedback";
import { assessPersonaReadiness, type BriefSnapshot, decodeHtmlText } from "@/lib/lead/contracts";
import {
  listWorkspaceTodos,
  readLatestBriefSnapshot,
  readRailConversationHistory,
  touchWorkspaceActivity,
} from "@/lib/lead/store";
import { loadInPlatformMorningBrief } from "@/lib/phase4/in-platform-brief";
import { buildProactiveTriggers } from "@/lib/rail/brain-core";
import { readJarvisBrain } from "@/lib/rail/brain-store";
import type { Item, Profile } from "@/lib/types";
import { dailyCompetitorChecksAvailable, isWritable } from "@/lib/variant";
import type { PersonaLike } from "@/lib/workspace-rag/persona-matcher";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DAY_MS = 86_400_000;
const BANGKOK_OFFSET_MS = 7 * 3_600_000;
const EMPTY_SOURCE_HEALTH: SourceHealthSummary = { ok: 0, total: 0, stale: 0 };

function bangkokDayNumber(ms: number): number {
  return Math.floor((ms + BANGKOK_OFFSET_MS) / DAY_MS);
}

function dayNumberToIso(dayNum: number): string {
  return new Date(dayNum * DAY_MS).toISOString().slice(0, 10);
}

function bangkokGreeting(lang: Lang, name: string | null): string {
  const bkkHour = new Date(Date.now() + BANGKOK_OFFSET_MS).getUTCHours();
  const suffix = name ? `, ${name}` : "";
  if (lang === "th") {
    if (bkkHour >= 5 && bkkHour < 12) return `สวัสดีตอนเช้า${suffix}`;
    if (bkkHour >= 12 && bkkHour < 17) return `สวัสดีตอนบ่าย${suffix}`;
    return `สวัสดีตอนเย็น${suffix}`;
  }
  if (bkkHour >= 5 && bkkHour < 12) return `Good morning${suffix}`;
  if (bkkHour >= 12 && bkkHour < 17) return `Good afternoon${suffix}`;
  return `Good evening${suffix}`;
}

function bangkokDateLabel(lang: Lang): string {
  const formatter = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });
  return formatter.format(new Date());
}

function normalizeUrlKey(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const parsed = new URL(raw.trim());
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}

function normalizeTitleKey(raw: string | undefined): string {
  return decodeHtmlText(raw ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function sourceKeyFromLabel(label: string): string {
  const low = label.toLowerCase();
  if (low.includes("youtube")) return "youtube";
  if (low.includes("google news") || low.includes("gnews")) return "gnews";
  if (low.includes("tiktok")) return "tiktok";
  if (low.includes("facebook") || low.includes("fb")) return "fb_ads";
  if (low.includes("reddit")) return "reddit";
  if (low.includes("web") || low.includes("bing") || low.includes("ddg")) return "web";
  return "gnews";
}

function buildDailySeries(
  items: Item[],
  lang: Lang,
): {
  activityDays: BentoDayBucket[];
  calendarData: { monthLabel: string; leadingBlanks: number; days: BentoCalendarDay[] };
  deltaPct: number | null;
} {
  const todayNum = bangkokDayNumber(Date.now());
  const counts = new Map<number, number>();
  let lastDay = -Infinity;

  let recent7 = 0;
  let prior7 = 0;

  for (const item of items) {
    const ms = Date.parse(item.created_at || item.published || "");
    if (!Number.isFinite(ms)) continue;
    const dayNum = bangkokDayNumber(ms);
    counts.set(dayNum, (counts.get(dayNum) ?? 0) + 1);
    if (dayNum > lastDay) lastDay = dayNum;
    const ageDays = todayNum - dayNum;
    if (ageDays >= 0 && ageDays < 7) recent7 += 1;
    else if (ageDays >= 7 && ageDays < 14) prior7 += 1;
  }

  const deltaPct = prior7 > 0 ? Math.round(((recent7 - prior7) / prior7) * 100) : null;
  const endDay = Number.isFinite(lastDay) ? lastDay : todayNum;

  const fullFmt = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const shortFmt = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "numeric",
    timeZone: "UTC",
  });

  const activityDays: BentoDayBucket[] = Array.from({ length: 14 }, (_, idx) => {
    const dayNum = endDay - 13 + idx;
    const ms = dayNum * DAY_MS;
    return {
      key: dayNumberToIso(dayNum),
      label: fullFmt.format(ms),
      shortLabel: shortFmt.format(ms),
      count: counts.get(dayNum) ?? 0,
    };
  });

  // Build Bangkok month calendar around the latest active day (or today if empty).
  const anchorDate = new Date(endDay * DAY_MS);
  const year = anchorDate.getUTCFullYear();
  const month = anchorDate.getUTCMonth();
  const firstOfMonthMs = Date.UTC(year, month, 1);
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const firstDow = new Date(firstOfMonthMs).getUTCDay(); // 0=Sun..6=Sat
  const leadingBlanks = (firstDow + 6) % 7; // Monday-first

  const monthFmt = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const todayIso = dayNumberToIso(todayNum);
  const days: BentoCalendarDay[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const dayNum = Math.floor(Date.UTC(year, month, idx + 1) / DAY_MS);
    const key = dayNumberToIso(dayNum);
    return {
      key,
      dayNumber: idx + 1,
      count: counts.get(dayNum) ?? 0,
      isToday: key === todayIso,
    };
  });

  return {
    activityDays,
    calendarData: {
      monthLabel: monthFmt.format(firstOfMonthMs),
      leadingBlanks,
      days,
    },
    deltaPct,
  };
}

function buildNewsRows(
  items: Item[],
  brief: BriefSnapshot | null,
  competitorNames: string[],
): BentoNewsRow[] {
  const heroUrlKey = normalizeUrlKey(brief?.heroHighlight.sourceUrl);
  const heroTitleKey = normalizeTitleKey(brief?.heroHighlight.headline);
  const seenUrls = new Set<string>(heroUrlKey ? [heroUrlKey] : []);
  const seenTitles = new Set<string>(heroTitleKey ? [heroTitleKey] : []);
  const loweredComps = competitorNames.map((n) => n.trim().toLowerCase()).filter(Boolean);

  const rows: BentoNewsRow[] = [];

  for (const h of brief?.newsHighlights ?? []) {
    const uKey = normalizeUrlKey(h.url);
    const tKey = normalizeTitleKey(h.title);
    if ((uKey && seenUrls.has(uKey)) || (tKey && seenTitles.has(tKey))) continue;
    if (uKey) seenUrls.add(uKey);
    if (tKey) seenTitles.add(tKey);
    const ms = Date.parse(h.publishedAt || brief?.briefDate || "");
    const dayKey = Number.isFinite(ms) ? dayNumberToIso(bangkokDayNumber(ms)) : "";
    rows.push({
      id: `brief-${h.id}`,
      title: decodeHtmlText(h.title),
      url: h.url,
      source: sourceKeyFromLabel(h.sourceLabel),
      dateIso: h.publishedAt || brief?.briefDate || "",
      dayKey,
      category: h.category === "competitor" ? "competitor" : "market",
      reach: 0,
    });
  }

  const sortedItems = [...items].sort(
    (a, b) =>
      (Date.parse(b.created_at || b.published || "") || 0) -
      (Date.parse(a.created_at || a.published || "") || 0),
  );

  for (const item of sortedItems) {
    const uKey = normalizeUrlKey(item.url);
    const tKey = normalizeTitleKey(item.title);
    if ((uKey && seenUrls.has(uKey)) || (tKey && seenTitles.has(tKey))) continue;
    if (uKey) seenUrls.add(uKey);
    if (tKey) seenTitles.add(tKey);
    const ms = Date.parse(item.created_at || item.published || "");
    const dayKey = Number.isFinite(ms) ? dayNumberToIso(bangkokDayNumber(ms)) : "";
    const hay = `${item.title} ${item.keyword} ${item.author ?? ""}`.toLowerCase();
    const isCompetitor = loweredComps.some((comp) => hay.includes(comp));
    rows.push({
      id: `item-${item.id}`,
      title: decodeHtmlText(item.title),
      url: item.url,
      source: item.source,
      dateIso: item.created_at || item.published || "",
      dayKey,
      category: isCompetitor ? "competitor" : "market",
      reach: Number(item.views ?? item.score ?? 0) || 0,
    });
  }

  return rows;
}

/**
 * Server wrapper for the in-platform Morning Brief: loads the freshest
 * verified Central chunks for this workspace's persona (no LLM call on page
 * load) and renders the client card. Mounted in a Suspense boundary so a
 * slow read never blocks the rest of Overview.
 */
async function MorningBriefServerCard({
  workspaceId,
  persona,
  lang,
}: {
  workspaceId: string | null;
  persona: PersonaLike | null;
  lang: Lang;
}) {
  const brief = await loadInPlatformMorningBrief({
    workspaceId,
    persona,
    now: new Date(),
  });
  return (
    <MorningBriefCard
      lang={lang}
      generatedDate={brief.generatedDate}
      signals={brief.signals}
      calendarMoments={brief.calendarMoments}
      unavailable={brief.unavailable}
    />
  );
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    keyword?: string;
    profile?: string;
    days?: string;
    platform?: string | string[];
    error?: string;
    "get-started"?: string;
  }>;
}) {
  const sp = await searchParams;
  const writable = isWritable();
  const deviceAgentEnabled = isDeviceAgentEnabled();
  const platformParam = Array.isArray(sp.platform) ? sp.platform[0] : sp.platform;
  const platform = (typeof platformParam === "string" ? platformParam.trim() : "") || "all";
  const platformKey = platform.toLowerCase();
  // Keep the selected platform on keyword results; only the Google News aliases collapse.
  const platformItemsSource =
    platformKey === "all" ? "" : platformKey === "google_news" ? "gnews" : platformKey;

  // Wave 1: request- and workspace-level reads that do not depend on the scope.
  const [
    lang,
    workspaceId,
    scope,
    profiles,
    workspaceContext,
    businessProfile,
    leadBriefResult,
    leadTodos,
    leadHistory,
    leadChatQuota,
    leadCronQuota,
  ] = await Promise.all([
    getLang(),
    activeWorkspaceId(),
    resolveScope({
      keyword: sp.keyword ?? sp.q,
      profile: sp.profile,
      days: sp.days,
    }),
    writable ? listProfiles().catch(() => [] as Profile[]) : Promise.resolve([] as Profile[]),
    getWorkspaceContext(),
    getBusinessProfile(),
    readLatestBriefSnapshot(),
    listWorkspaceTodos(),
    readRailConversationHistory(30),
    readBucketQuota("chat").catch(() => null),
    readBucketQuota("cron").catch(() => null),
  ]);

  // Activity tracking is a write; defer it so GET rendering never waits on the DB.
  after(touchWorkspaceActivity(workspaceId ?? undefined));

  const q = scope.keyword;
  const days = scope.days;

  const scopeParams = new URLSearchParams();
  if (scope.keyword) scopeParams.set("keyword", scope.keyword);
  if (days) scopeParams.set("days", String(days));
  if (scope.profile) scopeParams.set("profile", String(scope.profile.id ?? scope.profile.name));
  const scopeQuery = scopeParams.size ? `?${scopeParams}` : "";
  const itemsHref = researchItemsHref(scope.params);
  const termsHref = `/live/terms${scopeQuery}`;

  const exportParams = new URLSearchParams(scopeParams);
  if (!scope.keyword && scope.keywords.length) {
    exportParams.delete("profile");
    exportParams.set("keywords", scope.keywords.join(","));
  }
  if (platform !== "all") exportParams.set("source", platform);
  if (days) {
    exportParams.set("savedSince", new Date(Date.now() - days * DAY_MS).toISOString());
  }
  const exportQuery = exportParams.size ? `?${exportParams}` : "";
  const csvHref = `/api/export/items${exportQuery}`;
  const aiHref = `/api/export/analysis${exportQuery}`;

  const pairedDevicesPromise =
    deviceAgentEnabled && writable
      ? listDevicesForSession({
          list: (wsId) => listAgentDevices(wsId, false),
          session: {
            userId: workspaceContext.accountId ?? "",
            workspaceId: workspaceContext.workspace?.workspaceId ?? null,
            membershipActive: Boolean(workspaceContext.workspace),
            isOwner: Boolean(workspaceContext.workspace?.isOwner),
          },
        }).then((devices) =>
          devices.map((device) => ({
            ...device,
            online: isDeviceOnline(device.lastSeenAt, Date.now()),
          })),
        )
      : Promise.resolve([]);

  // Wave 2: reads scoped to the resolved workspace and research scope.
  const summaryPromise = getSummary({ q, days, keywords: scope.keywords });
  const compareWindowDays = days > 0 ? days : 7;
  const [
    searchSources,
    data,
    previousPeriodData,
    sourceStatuses,
    activeJob,
    worldPulse,
    jarvisBrain,
    competitorRecords,
    latestMarketBrief,
    pilotTargets,
    marketDecisions,
    pairedDevices,
    startProgress,
    workspaceLatestAt,
  ] = await Promise.all([
    getSearchSources(workspaceId),
    summaryPromise,
    getSummary({
      q,
      days: compareWindowDays,
      offsetDays: compareWindowDays,
      keywords: scope.keywords,
    }).catch(() => null),
    getSourceStatus().catch(() => ({})),
    writable ? getActiveJob().catch(() => null) : Promise.resolve(null),
    getWorldPulse().catch(() => ({
      fetchedAt: new Date().toISOString(),
      trends: [],
      wiki: [],
      errors: ["world_pulse: unavailable"],
    })),
    workspaceId ? readJarvisBrain().catch(() => null) : Promise.resolve(null),
    workspaceId ? readCompetitorsResult() : Promise.resolve({ status: "empty" as const }),
    workspaceId ? readLatestMarketBriefRun(workspaceId) : Promise.resolve(null),
    workspaceId ? readCompetitorUrlTargets(workspaceId).catch(() => null) : Promise.resolve(null),
    workspaceId ? readMarketCandidateDecisions(workspaceId) : Promise.resolve(new Map()),
    pairedDevicesPromise,
    summaryPromise.then((summary) => getStartProgress(summary.total > 0)),
    workspaceId ? latestItemAt().catch(() => undefined) : Promise.resolve(undefined),
  ]);

  // Local browser ad sources join the server picker only when the dev-only gate is on;
  // `getSearchSources` has already checked the per-source enable switch.
  const localBrowserSources = new Set(searchSources.localBrowserSources);
  const pickerList = deviceAgentEnabled
    ? searchSources.pickerList
    : searchSources.pickerList.filter(
        (source) => isInlineSource(source.key) || localBrowserSources.has(source.key),
      );

  const sources = Object.entries(data.bySource).sort((a, b) => b[1] - a[1]);
  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...data.items.map((item) => item.keyword),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  const latest = [...data.items].sort(
    (a, b) => (Date.parse(b.created_at || "") || 0) - (Date.parse(a.created_at || "") || 0),
  );
  const latestAt = latest[0]?.created_at ?? null;

  const leadBrief = leadBriefResult.status === "ok" ? leadBriefResult.value : null;
  const leadReadiness = assessPersonaReadiness(businessProfile);
  const canWriteLead =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  const enabledMarketSources = new Set(
    searchSources.settings.filter((row) => row.enabled).map((row) => row.sourceId),
  );
  const confirmedMarketCompetitors =
    competitorRecords.status === "ok"
      ? competitorRecords.value.filter(
          (record) => record.confirmed && record.workspaceId === workspaceId,
        )
      : [];
  const marketPlan = buildMarketPlan({
    profile: businessProfile,
    competitors: confirmedMarketCompetitors,
    enabled: enabledMarketSources,
  });
  const marketScopeChanged = Boolean(
    latestMarketBrief &&
      latestMarketBrief.scopeKey !==
        marketScopeKey({
          profile: businessProfile,
          enabled: enabledMarketSources,
          publicTopic: latestMarketBrief.publicTopic,
        }),
  );
  const knownMarketUrls =
    competitorRecords.status === "ok"
      ? competitorRecords.value
          .filter((record) => record.workspaceId === workspaceId)
          .flatMap((record) => record.urls)
      : [];
  const marketCandidates =
    latestMarketBrief && !marketScopeChanged && competitorRecords.status !== "error"
      ? discoverMarketCandidates({
          plan: {
            scopeKey: latestMarketBrief.scopeKey,
            questions: latestMarketBrief.plan.questions,
            gaps: latestMarketBrief.plan.gaps,
          },
          run: {
            questions: latestMarketBrief.questions,
            attempts: latestMarketBrief.attempts,
            findings: latestMarketBrief.findings,
            gaps: latestMarketBrief.gaps,
          },
          knownUrls: knownMarketUrls,
          profile: businessProfile,
          topic: latestMarketBrief.publicTopic,
        }).filter((candidate) => !marketDecisions.has(candidate.key))
      : [];
  const canDecideMarket =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canExport = caps.exportData || (writable && !workspaceContext.enabled);
  const canCollect =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "collect.run",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  const activeFilterCount =
    Number(Boolean(scope.keyword)) +
    Number(Boolean(scope.profile)) +
    Number(Boolean(days)) +
    Number(platform !== "all");

  function rangeHref(nextDays: number) {
    const params = new URLSearchParams(scopeParams);
    if (nextDays > 0) params.set("days", String(nextDays));
    else params.delete("days");
    const query = params.toString();
    return `/live${query ? `?${query}` : ""}`;
  }

  const rangeOptions: ScopeRangeOption[] = [
    { days: 7, label: tr(lang, "7 วัน"), href: rangeHref(7), active: days === 7 },
    { days: 30, label: tr(lang, "30 วัน"), href: rangeHref(30), active: days === 30 },
    {
      days: 0,
      label: tr(lang, "ทั้งหมด"),
      href: rangeHref(0),
      active: !days || (days !== 7 && days !== 30),
    },
  ];

  const workspaceDisplayName =
    businessProfile?.business_name || workspaceContext.workspace?.name || "TrendRail";
  const greeting = bangkokGreeting(lang, workspaceDisplayName);
  const dateLabel = bangkokDateLabel(lang);

  const chatQuotaLabel = leadChatQuota
    ? lang === "th"
      ? `แชต ${leadChatQuota.used}/${leadChatQuota.limit}`
      : `Chat ${leadChatQuota.used}/${leadChatQuota.limit}`
    : lang === "th"
      ? "แชต: ไม่พร้อมใช้งาน"
      : "Chat: unavailable";
  const cronQuotaLabel = leadCronQuota
    ? `Monitor ${leadCronQuota.used}/${leadCronQuota.limit}`
    : lang === "th"
      ? "มอนิเตอร์: ไม่พร้อมใช้งาน"
      : "Monitor: unavailable";

  const { activityDays, calendarData, deltaPct } = buildDailySeries(data.items, lang);
  const whatChanged = computeWhatChanged(data.items, sourceStatuses);
  const proactiveTriggers = buildProactiveTriggers({
    worldPulse,
    priceWatchTargets: pilotTargets,
    newItems24h: whatChanged.newItems24h,
    staleSources: whatChanged.sourceHealth.stale,
    profile: businessProfile,
    lang,
  });
  const priceWatchSummary = computePriceWatchSummary(pilotTargets);
  const termMomentum = computeRisingTerms(data.topTerms, previousPeriodData?.topTerms ?? []);
  const slimActiveJob = slimFeedbackJob(activeJob);
  const competitorNames = [
    ...confirmedMarketCompetitors.map((c) => c.name),
    ...(businessProfile?.competitors ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  const newsRows = buildNewsRows(data.items, leadBrief, competitorNames);

  const actionablePilotTargets = (pilotTargets ?? []).filter(
    (target) =>
      confirmedMarketCompetitors.some((c) => c.id === target.competitorId) &&
      (!target.latest ||
        target.latest.status === "failed" ||
        target.latest.status === "read_failed"),
  );
  const showGetStarted = data.total === 0;
  const showMarketCandidates = Boolean(
    workspaceId && canDecideMarket && !marketScopeChanged && marketCandidates.length > 0,
  );
  const showPilotActionable = Boolean(workspaceId && actionablePilotTargets.length > 0);
  const hasActionable = showGetStarted || showMarketCandidates || showPilotActionable;

  const exportLinksSlot = (
    <>
      {canExport ? (
        <div className="flex flex-wrap items-center gap-2">
          <a href={csvHref} className="btn btn-ghost btn-sm">
            CSV
          </a>
          <a href={aiHref} className="btn btn-ghost btn-sm">
            AI JSON
          </a>
        </div>
      ) : null}
    </>
  );

  const headerSlot = (
    <OverviewControls
      key="overview-controls"
      lang={lang}
      greeting={greeting}
      dateLabel={dateLabel}
      latestAt={latestAt}
      workspaceName={workspaceDisplayName}
      personaReady={leadReadiness === "ready"}
      personaProducts={businessProfile?.products ?? ""}
      personaAudience={businessProfile?.audience ?? ""}
      chatQuotaLabel={chatQuotaLabel}
      cronQuotaLabel={cronQuotaLabel}
      rangeOptions={rangeOptions}
      canCollect={canCollect}
      activeFilterCount={activeFilterCount}
      exportLinksSlot={canExport ? exportLinksSlot : undefined}
      collectSlot={
        <FetchStrip
          sources={pickerList}
          profiles={profiles.filter((profile) => canSearchSources(profile.sources, pickerList))}
          enabled={canCollect}
          devices={pairedDevices}
          deviceAgentEnabled={deviceAgentEnabled}
        />
      }
      filterSlot={
        <ContextBar
          action="/live"
          scope={scope}
          keywordOptions={keywordOptions}
          total={data.total}
        />
      }
    />
  );

  const actionableSlot = hasActionable ? (
    <div className="bento-actionable-banner">
      {showGetStarted ? <GetStartedCard progress={startProgress} /> : null}
      {showMarketCandidates && workspaceId ? (
        <MarketCheck
          key={`market-check:${workspaceId}`}
          workspace={workspaceId}
          profile={businessProfile}
          latest={latestMarketBrief}
          plannedQuestions={canCollect ? marketPlan.questions : []}
          candidates={marketCandidates}
          canRun={canCollect}
          canDecide={canDecideMarket}
          scopeChanged={marketScopeChanged}
          targetComplete={Boolean(
            competitorTarget(businessProfile, latestMarketBrief?.publicTopic),
          )}
          webEnabled={enabledMarketSources.has("gnews")}
          th={lang === "th"}
        />
      ) : null}
      {showPilotActionable && workspaceId ? (
        <CompetitorUrlPilot
          key={`competitor-url-pilot:${workspaceId}`}
          workspaceId={workspaceId}
          competitors={confirmedMarketCompetitors.map(({ id, name }) => ({ id, name }))}
          targets={actionablePilotTargets}
          canRun={canCollect}
          scheduleAvailable={dailyCompetitorChecksAvailable()}
          th={lang === "th"}
        />
      ) : null}
    </div>
  ) : undefined;

  const pulseBarSlot = (
    <OverviewPulseBar
      key={workspaceId ?? "no-workspace"}
      lang={lang}
      workspaceId={workspaceId}
      initialLatestAt={workspaceLatestAt}
      initialSourceHealth={workspaceId ? whatChanged.sourceHealth : EMPTY_SOURCE_HEALTH}
      initialPriceWatch={priceWatchSummary}
      initialActiveJob={
        workspaceId && slimActiveJob
          ? {
              id: slimActiveJob.id,
              status: slimActiveJob.status,
              keyword: slimActiveJob.payload?.q ?? slimActiveJob.payload?.keyword,
            }
          : null
      }
      itemsHref={itemsHref}
    />
  );

  const signalsKpiSlot = (
    <BentoSignalsKpi
      data={data}
      sources={sources}
      deltaPct={deltaPct}
      newItems24h={whatChanged.newItems24h}
      viewsPerDay={whatChanged.viewsPerDay}
      itemsHref={itemsHref}
      termsHref={termsHref}
      sourcesHref="/live/sources"
      topReachHref={researchItemsHref(scope.params, { sort: "score", dir: "desc" })}
      lang={lang}
    />
  );

  const keywordsSlot = (
    <BentoTrendingKeywords
      topTerms={data.topTerms}
      termMomentum={termMomentum}
      termsHref={termsHref}
      itemTermHref={(word) =>
        researchItemsHref(scope.params, { q: word, source: platformItemsSource })
      }
      mediaItems={data.items}
      platform={platform}
      sampled={data.sampled}
      sampleSize={data.sampleSize}
      lang={lang}
    />
  );

  const videosSlot = <BentoTopVideos items={data.items} lang={lang} />;

  const footerLinksSlot = (
    <nav className="bento-footer-nav" aria-label={tr(lang, "ภาพรวม")}>
      <Link href={itemsHref}>
        <T th="รายการ" />
      </Link>
      <Link href={termsHref}>
        <T th="คำยอดนิยม" />
      </Link>
      <Link href="/live/sources">
        <T th="แหล่งข่าว" />
      </Link>
      <Link href="/live/ads">
        <T th="โฆษณา" />
      </Link>
      <Link href="/live/monitor">
        <T th="ติดตามราคา" />
      </Link>
      <Link href="/live/settings">
        <T th="ตั้งค่า" />
      </Link>
    </nav>
  );

  return (
    <section className="page active bento-overview" id="page-overview">
      <OverviewBento
        supportAvailable={writable}
        lang={lang}
        workspaceName={workspaceContext.workspace?.name ?? null}
        profile={businessProfile}
        personaReadiness={leadReadiness}
        initialBrief={leadBrief}
        initialTodos={leadTodos}
        initialHistory={leadHistory}
        canWrite={canWriteLead}
        chatQuotaLabel={chatQuotaLabel}
        cronQuotaLabel={cronQuotaLabel}
        headerSlot={headerSlot}
        pulseBarSlot={pulseBarSlot}
        morningBriefSlot={
          <Suspense fallback={<MorningBriefCardFallback lang={lang} />}>
            <MorningBriefServerCard
              workspaceId={workspaceId}
              persona={businessProfile}
              lang={lang}
            />
          </Suspense>
        }
        actionableSlot={actionableSlot}
        signalsKpiSlot={signalsKpiSlot}
        activityDays={activityDays}
        calendarData={calendarData}
        newsRows={newsRows}
        keywordsSlot={keywordsSlot}
        videosSlot={videosSlot}
        worldPulse={worldPulse}
        proactiveTriggers={proactiveTriggers}
        brainCounts={
          jarvisBrain
            ? {
                memories: jarvisBrain.memories.length,
                playbooks: jarvisBrain.playbooks.length,
              }
            : undefined
        }
        footerLinksSlot={footerLinksSlot}
        weeklyForecastSlot={
          // biome-ignore lint/complexity/noUselessFragments: grouped conditional slot for the lower bento area
          <>
            {workspaceId ? (
              <Suspense fallback={<WeeklyForecastCardFallback lang={lang} />}>
                <WeeklyForecastCard workspaceId={workspaceId} lang={lang} />
              </Suspense>
            ) : null}
          </>
        }
        canCollect={canCollect}
        itemsHref={itemsHref}
        totalItems={data.total}
      />
    </section>
  );
}
