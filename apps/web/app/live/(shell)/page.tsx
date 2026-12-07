import Link from "next/link";
import { after } from "next/server";
import { T } from "@/components/i18n/language-provider";
import { LineChart } from "@/components/live/charts";
import { CollectionActivity } from "@/components/live/collection-activity";
import { CompetitorUrlPilot } from "@/components/live/competitor-url-pilot";
import { ContextBar } from "@/components/live/context-bar";
import { FetchStrip } from "@/components/live/fetch-strip";
import { GetStartedCard } from "@/components/live/get-started";
import { ItemRows } from "@/components/live/item-rows";
import { LeadStudio } from "@/components/live/lead-studio";
import { MarketBrief } from "@/components/live/market-brief";
import { MarketCheck } from "@/components/live/market-check";
import {
  OverviewBrief,
  OverviewMetricStrip,
  OverviewSources,
  OverviewStory,
} from "@/components/live/overview-brief";
import { OverviewControls } from "@/components/live/overview-controls";
import {
  OverviewDeepDiveTabs,
  OverviewPulseTabs,
  type OverviewTabItem,
} from "@/components/live/overview-workbench";
import { ProcessForm } from "@/components/live/process-form";
import { SubmitButton } from "@/components/submit-button";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { listAgentDevices } from "@/lib/agent/device-store";
import { listDevicesForSession } from "@/lib/agent/devices";
import { generateConclusion, generateSwotAction, regenerateConclusion } from "@/lib/ai/actions";
import { formatProvenanceLabel } from "@/lib/ai/contracts";
import { readBucketQuota } from "@/lib/ai/quota";
import {
  type AiOutputMeta,
  conclusionScopeKey,
  getBusinessProfile,
  getConclusion,
  getSwotWithMeta,
} from "@/lib/ai/store";
import { competitorTarget, discoverMarketCandidates } from "@/lib/analysis/market-candidates";
import { buildMarketPlan, marketScopeKey } from "@/lib/analysis/market-plan";
import { readCompetitorUrlTargets } from "@/lib/data/competitor-url-pilot";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { isDeviceOnline } from "@/lib/data/jobs";
import { getSummary, listProfiles, sourceLabel } from "@/lib/data/live";
import { readLatestMarketBriefRun } from "@/lib/data/market-brief-runs";
import { readMarketCandidateDecisions } from "@/lib/data/market-decisions";
import { researchItemsHref } from "@/lib/data/research-links";
import { resolveScope } from "@/lib/data/scope";
import { getSearchSources } from "@/lib/data/search-sources";
import { canSearchSources, isInlineSource } from "@/lib/data/sources";
import { formatDate } from "@/lib/format-date";
import { getStartProgress } from "@/lib/get-started";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { assessPersonaReadiness } from "@/lib/lead/contracts";
import {
  listWorkspaceTodos,
  readLatestBriefSnapshot,
  readRailConversationHistory,
  touchWorkspaceActivity,
} from "@/lib/lead/store";
import type { Profile } from "@/lib/types";
import { dailyCompetitorChecksAvailable, isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function formatAiMeta(meta: AiOutputMeta | null, lang: "th" | "en"): string | null {
  if (!meta) return null;
  const parts: string[] = [];
  if (meta.generatedAt) {
    parts.push(`${tr(lang, "อัปเดตล่าสุด")} ${formatDate(meta.generatedAt, lang)}`);
  }
  if (typeof meta.itemCount === "number") {
    parts.push(
      trTemplate(lang, "จาก {count} รายการ", { count: meta.itemCount.toLocaleString("en-US") }),
    );
  }
  if (meta.sources?.length) {
    parts.push(meta.sources.slice(0, 4).map(sourceLabel).join(", "));
  }
  if (meta.origin === "fallback") {
    parts.push(tr(lang, "สรุปอัตโนมัติจากข้อมูลดิบ"));
  } else if (meta.origin === "fixture") {
    parts.push(tr(lang, "ข้อมูลตัวอย่าง"));
  }
  return parts.length ? parts.join(" · ") : null;
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    keyword?: string;
    profile?: string;
    days?: string;
    platform?: string;
    error?: string;
    "get-started"?: string;
  }>;
}) {
  const sp = await searchParams;
  const writable = isWritable();
  const deviceAgentEnabled = isDeviceAgentEnabled();
  const platform = sp.platform ?? "all";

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
    // Search Now lives on the overview only (owner decision 2026-11-16); other pages keep filters.
    // Profiles table missing: keyword-only search form.
    writable ? listProfiles().catch(() => [] as Profile[]) : Promise.resolve([] as Profile[]),
    getWorkspaceContext(),
    getBusinessProfile(),
    readLatestBriefSnapshot(),
    listWorkspaceTodos(),
    readRailConversationHistory(30),
    readBucketQuota("chat").catch(() => ({ used: 0, limit: 150, remaining: 150 })),
    readBucketQuota("cron").catch(() => ({ used: 0, limit: 60, remaining: 60 })),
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
    exportParams.set("savedSince", new Date(Date.now() - days * 86_400_000).toISOString());
  }
  const exportQuery = exportParams.size ? `?${exportParams}` : "";
  const csvHref = `/api/export/items${exportQuery}`;
  const aiHref = `/api/export/analysis${exportQuery}`;

  // SWOT shares the conclusion scope fingerprint; the profile nudge shows when
  // no profile is saved (generation still works with a generic fallback).
  const aiScopeKey = conclusionScopeKey({
    keyword: scope.keyword,
    keywords: scope.keywords,
    days,
  });
  const pairedDevicesPromise =
    deviceAgentEnabled && writable
      ? listDevicesForSession({
          list: (workspaceId) => listAgentDevices(workspaceId, false),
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
  const [
    searchSources,
    data,
    ai,
    { swot, meta: swotMeta },
    integrationSettings,
    competitorRecords,
    latestMarketBrief,
    pilotTargets,
    marketDecisions,
    pairedDevices,
    startProgress,
  ] = await Promise.all([
    getSearchSources(workspaceId),
    summaryPromise,
    getConclusion(aiScopeKey),
    getSwotWithMeta(aiScopeKey),
    workspaceId ? getIntegrationSettings(workspaceId).catch(() => []) : Promise.resolve([]),
    workspaceId ? readCompetitorsResult() : Promise.resolve({ status: "empty" as const }),
    workspaceId ? readLatestMarketBriefRun(workspaceId) : Promise.resolve(null),
    workspaceId ? readCompetitorUrlTargets(workspaceId).catch(() => null) : Promise.resolve(null),
    workspaceId ? readMarketCandidateDecisions(workspaceId) : Promise.resolve(new Map()),
    pairedDevicesPromise,
    summaryPromise.then((summary) => getStartProgress(summary.total > 0)),
  ]);

  const pickerList = deviceAgentEnabled
    ? searchSources.pickerList
    : searchSources.pickerList.filter((source) => isInlineSource(source.key));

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

  const top = data.items
    .filter((item) => platform === "all" || item.source === platform)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 6);
  const scores = data.items
    .map((item) => Number(item.score) || 0)
    .filter((score) => score > 0)
    .sort((a, b) => b - a);
  const high = scores[0] ?? 0;
  const low = scores[scores.length - 1] ?? 0;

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
    integrationSettings.filter((row) => row.enabled).map((row) => row.sourceId),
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
  const aiMetaText = formatAiMeta(ai.meta, lang);
  const swotMetaText = formatAiMeta(swotMeta, lang);
  const aiProvenance = formatProvenanceLabel(ai.meta, lang);
  const swotProvenance = formatProvenanceLabel(swotMeta, lang);

  const canSwot =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  function platformHref(next: string) {
    const params = new URLSearchParams(scopeParams);
    if (next !== "all") params.set("platform", next);
    const query = params.toString();
    return `/live${query ? `?${query}` : ""}#overview-featured`;
  }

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
  const activeFilterCount = Number(Boolean(scope.keyword)) + Number(Boolean(scope.profile)) + Number(Boolean(days)) + Number(platform !== "all");

  const overviewHeading = (
    <h2 className="visually-hidden">
      <T th="ภาพรวม" />
    </h2>
  );

  const reachCaption = data.sampled
    ? trTemplate(lang, "ตัวอย่าง {sample} จาก {total} รายการ", {
        sample: data.sampleSize.toLocaleString("en-US"),
        total: data.total.toLocaleString("en-US"),
      })
    : trTemplate(lang, "{count}/{total} รายการที่มี reach", {
        count: String(scores.length),
        total: String(data.total),
      });

  const pulseItems: OverviewTabItem[] = [
    {
      value: "activity",
      label: tr(lang, "กิจกรรมการเก็บข้อมูล"),
      content: <CollectionActivity data={data} lang={lang} itemsHref={itemsHref} />,
    },
    ...(scores.length > 0
      ? [
          {
            value: "reach",
            label: tr(lang, "การกระจายของ Reach"),
            content: (
              <div className="overview-reach-panel">
                <p className="chart-note">
                  {reachCaption}{" "}
                  <span>
                    {low.toLocaleString("en-US")} - {high.toLocaleString("en-US")}
                  </span>
                </p>
                <div className="line-box">
                  <LineChart values={data.items.map((item) => Number(item.score) || 0)} />
                </div>
                <div className="metric-grid">
                  <div className="m">
                    <b>{high.toLocaleString("en-US")}</b>
                    <span>
                      <T th="Reach สูงสุด" />
                    </span>
                  </div>
                  <div className="m">
                    <b>{low.toLocaleString("en-US")}</b>
                    <span>
                      <T th="Reach ต่ำสุด" />
                    </span>
                  </div>
                </div>
              </div>
            ),
          },
        ]
      : []),
  ];

  const workbenchItems: OverviewTabItem[] = [
    {
      value: "featured",
      label: tr(lang, "รายการเด่น"),
      count: top.length,
      content: (
        <div className="overview-desk">
          <div className="card table-panel overview-featured" id="overview-featured">
            <div className="tbl-head">
              <h3>
                {tr(lang, "รายการเด่น")} ({top.length} / {data.total.toLocaleString("en-US")}
                {data.sampled ? ` (${tr(lang, "ตัวอย่าง")})` : ""})
              </h3>
              <nav className="tbl-tabs" aria-label={tr(lang, "รายการเด่น")}>
                <Link
                  href={platformHref("all")}
                  className={platform === "all" ? "active" : ""}
                  aria-current={platform === "all" ? "page" : undefined}
                >
                  <T th="ทั้งหมด" />
                </Link>
                {sources.map(([source]) => (
                  <Link
                    key={source}
                    href={platformHref(source)}
                    className={platform === source ? "active" : ""}
                    aria-current={platform === source ? "page" : undefined}
                  >
                    {sourceLabel(source)}
                  </Link>
                ))}
              </nav>
              <Link
                href={researchItemsHref(scope.params, {
                  source: platform === "all" ? "" : platform,
                  sort: "score",
                  dir: "desc",
                })}
                className="btn btn-ghost btn-sm"
              >
                <T th="ดูทั้งหมด" />
              </Link>
            </div>
            <div className="tbl-scroll">
              {top.length ? (
                <ItemRows items={top} withSignal={false} lang={lang} />
              ) : (
                <div className="empty">
                  <T th="ยังไม่มีข้อมูลในขอบเขตนี้ ลองขยายช่วงเวลาหรือล้างตัวกรอง" />
                </div>
              )}
            </div>
          </div>
          <aside className="side-stack">
            <div className="card">
              <div className="card-head">
                <h3>
                  <T th="คำยอดนิยม" />
                </h3>
                <Link href={termsHref} className="btn btn-ghost btn-sm">
                  <T th="ดูทั้งหมด" />
                </Link>
              </div>
              <div className="terms">
                {data.topTerms.length ? (
                  data.topTerms.map(([word, count]) => (
                    <Link
                      prefetch={false}
                      className="term"
                      key={word}
                      href={researchItemsHref(scope.params, { q: word })}
                      aria-label={trTemplate(lang, "ดูรายการที่มีคำว่า {word}", { word })}
                    >
                      {word}
                      <b>{count}</b>
                    </Link>
                  ))
                ) : (
                  <div className="empty">
                    <T th="ยังไม่มีคำที่พบบ่อยในขอบเขตนี้" />
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      ),
    },
    {
      value: "competitors",
      label: tr(lang, "คู่แข่งและตลาด"),
      content: (
        <>
          {workspaceId ? (
            <>
              <MarketCheck
                key={`market-check:${workspaceId}`}
                workspace={workspaceId}
                profile={businessProfile}
                latest={latestMarketBrief}
                plannedQuestions={canCollect ? marketPlan.questions : []}
                candidates={canDecideMarket && !marketScopeChanged ? marketCandidates : []}
                canRun={canCollect}
                canDecide={canDecideMarket}
                scopeChanged={marketScopeChanged}
                targetComplete={Boolean(
                  competitorTarget(businessProfile, latestMarketBrief?.publicTopic),
                )}
                webEnabled={enabledMarketSources.has("gnews")}
                th={lang === "th"}
              />
              {pilotTargets && confirmedMarketCompetitors.length > 0 ? (
                <CompetitorUrlPilot
                  key={`competitor-url-pilot:${workspaceId}`}
                  workspaceId={workspaceId}
                  competitors={confirmedMarketCompetitors.map(({ id, name }) => ({ id, name }))}
                  targets={pilotTargets.filter((target) =>
                    confirmedMarketCompetitors.some(
                      (competitor) => competitor.id === target.competitorId,
                    ),
                  )}
                  canRun={canCollect}
                  scheduleAvailable={dailyCompetitorChecksAvailable()}
                  th={lang === "th"}
                />
              ) : null}
              {businessProfile ? (
                <MarketBrief
                  products={businessProfile.products}
                  audience={businessProfile.audience}
                  items={data.items}
                  th={lang === "th"}
                />
              ) : (
                <div className="empty">
                  <T th="ยังไม่มี Business Profile สำหรับ Market Brief" />
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              <T th="ยังไม่มีข้อมูลคู่แข่งในพื้นที่ทำงานนี้" />
            </div>
          )}
        </>
      ),
    },
    {
      value: "analysis",
      label: tr(lang, "บทวิเคราะห์"),
      content: (
        <div className="overview-analysis">
          <div className="card analysis-card">
            <div className="card-head">
              <h3>
                <T th="สรุป AI" />
              </h3>
              {canSwot ? (
                <ProcessForm
                  action={ai.conclusion ? regenerateConclusion : generateConclusion}
                  title="กำลังสร้างสรุป AI…"
                  subtitle="กำลังรวบรวมรายการและสรุปประเด็นหลักด้วย AI"
                >
                  <small>
                    {lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}
                  </small>
                  <input type="hidden" name="keyword" value={scope.keyword} />
                  {scope.profile ? (
                    <input
                      type="hidden"
                      name="profile"
                      value={String(scope.profile.id ?? scope.profile.name)}
                    />
                  ) : null}
                  <input type="hidden" name="days" value={String(days)} />
                  <SubmitButton pendingTh="กำลังสร้าง…" className="btn btn-ghost btn-sm">
                    <T th={ai.conclusion ? "สร้างสรุปใหม่" : "สร้างสรุป"} />
                  </SubmitButton>
                </ProcessForm>
              ) : (
                <span className="chart-note">
                  <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างสรุป AI ได้" />
                </span>
              )}
            </div>
            {ai.conclusion ? (
              <>
                {aiMetaText || aiProvenance ? (
                  <div className="cluster cluster-sm analysis-meta">
                    {aiMetaText ? <p className="chart-note chart-note-wrap">{aiMetaText}</p> : null}
                    {aiProvenance ? <span className="pill pill-blue">{aiProvenance}</span> : null}
                  </div>
                ) : null}
                <p className="analysis-lead">{ai.conclusion.issues[0]}</p>
                <div className="analysis-grid">
                  <div>
                    <h4>
                      <T th="ประเด็นเด่น" />
                    </h4>
                    <ul className="latest-list">
                      {ai.conclusion.issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>
                      <T th="ความเสี่ยง" />
                    </h4>
                    <ul className="latest-list">
                      {ai.conclusion.risks.map((risk) => (
                        <li key={risk}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>
                      <T th="ทำอะไรต่อ" />
                    </h4>
                    <ul className="latest-list">
                      {ai.conclusion.suggestions.map((suggestion) => (
                        <li key={suggestion}>{suggestion}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <div className="empty">
                <T th="ยังไม่มีสรุป AI ในขอบเขตนี้ กดสร้างสรุปเพื่อเริ่มต้น" />
              </div>
            )}
          </div>

          <div className="card analysis-card">
            <div className="card-head">
              <h3>
                <T th="SWOT" />
              </h3>
              {canSwot ? (
                <ProcessForm
                  action={generateSwotAction}
                  title="กำลังวิเคราะห์…"
                  subtitle="กำลังวิเคราะห์จุดแข็ง จุดอ่อน โอกาส และอุปสรรคจากข้อมูลที่เก็บไว้"
                >
                  <small>
                    {lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}
                  </small>
                  <input type="hidden" name="keyword" value={scope.keyword} />
                  {scope.profile ? (
                    <input
                      type="hidden"
                      name="profile"
                      value={String(scope.profile.id ?? scope.profile.name)}
                    />
                  ) : null}
                  <input type="hidden" name="days" value={String(days)} />
                  <input type="hidden" name="scopeKey" value={aiScopeKey} />
                  <SubmitButton pendingTh="กำลังวิเคราะห์…" className="btn btn-ghost btn-sm">
                    <T th={swot ? "วิเคราะห์ SWOT ใหม่" : "วิเคราะห์ SWOT"} />
                  </SubmitButton>
                </ProcessForm>
              ) : (
                <span className="chart-note">
                  <T th="ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้" />
                </span>
              )}
            </div>
            {!businessProfile ? (
              <p className="chart-note">
                <T th="ยังไม่มี Business Profile" />{" "}
                <Link href="/live/settings?section=business">
                  <T th="ไปกรอกใน Settings" />
                </Link>
              </p>
            ) : null}
            {swot ? (
              <>
                {swotMetaText || swotProvenance ? (
                  <div className="cluster cluster-sm analysis-meta">
                    {swotMetaText ? (
                      <p className="chart-note chart-note-wrap">{swotMetaText}</p>
                    ) : null}
                    {swotProvenance ? (
                      <span className="pill pill-blue">{swotProvenance}</span>
                    ) : null}
                  </div>
                ) : null}
                <p className="analysis-lead">{swot.strengths[0]}</p>
                <div className="analysis-grid">
                  <div>
                    <h4>
                      <T th="จุดแข็ง" />
                    </h4>
                    <ul className="latest-list">
                      {swot.strengths.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>
                      <T th="จุดอ่อน" />
                    </h4>
                    <ul className="latest-list">
                      {swot.weaknesses.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>
                      <T th="โอกาส" />
                    </h4>
                    <ul className="latest-list">
                      {swot.opportunities.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>
                      <T th="อุปสรรค" />
                    </h4>
                    <ul className="latest-list">
                      {swot.threats.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <div className="empty">
                <T th="ยังไม่มี SWOT ในขอบเขตนี้ กดวิเคราะห์ SWOT เพื่อเริ่มต้น" />
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      value: "sources",
      label: tr(lang, "แหล่งข่าวและเรื่องราว"),
      count: sources.length,
      content: (
        <>
          <div className="overview-highlights">
            <OverviewSources data={data} sources={sources} lang={lang} />
            <OverviewStory
              latest={latest[0]}
              sampled={Boolean(data.sampled)}
              scoped={Boolean(q || scope.profile || days)}
              collect={canCollect}
              lang={lang}
            />
          </div>
          {data.total > 0 ? <GetStartedCard progress={startProgress} /> : null}
        </>
      ),
    },
  ];

  return (
    <section className="page active" id="page-overview">
      {overviewHeading}
      <OverviewBrief
        keyword={scope.keyword || scope.profile?.name || tr(lang, "ทุกคีย์เวิร์ด")}
        period={
          days ? trTemplate(lang, "{count} วัน", { count: String(days) }) : tr(lang, "ทุกช่วงเวลา")
        }
        workspaceName={workspaceContext.workspace?.name ?? null}
        personaReady={leadReadiness === "ready"}
        controlsSlot={<OverviewControls
          lang={lang}
          canCollect={canCollect}
          canExport={canExport}
          activeFilterCount={activeFilterCount}
          csvHref={csvHref}
          aiHref={aiHref}
          collectSlot={<FetchStrip
            sources={pickerList}
            profiles={profiles.filter((profile) => canSearchSources(profile.sources, pickerList))}
            enabled={canCollect}
            devices={pairedDevices}
            deviceAgentEnabled={deviceAgentEnabled}
          />}
          filterSlot={<ContextBar
            action="/live"
            scope={scope}
            keywordOptions={keywordOptions}
            total={data.total}
          />}
        />}
        lang={lang}
      />
      {data.total === 0 ? <GetStartedCard progress={startProgress} /> : null}

      <LeadStudio
        supportAvailable={writable}
        lang={lang}
        workspaceName={workspaceContext.workspace?.name ?? null}
        profile={businessProfile}
        personaReadiness={leadReadiness}
        initialBrief={leadBriefResult.status === "ok" ? leadBriefResult.value : null}
        initialTodos={leadTodos}
        initialHistory={leadHistory}
        canWrite={canWriteLead}
        chatQuotaLabel={
          lang === "th"
            ? `แชต ${leadChatQuota.used}/${leadChatQuota.limit}`
            : `Chat ${leadChatQuota.used}/${leadChatQuota.limit}`
        }
        cronQuotaLabel={
          lang === "th"
            ? `Monitor ${leadCronQuota.used}/${leadCronQuota.limit}`
            : `Monitor ${leadCronQuota.used}/${leadCronQuota.limit}`
        }
      />

      <OverviewMetricStrip
        data={data}
        sources={sources}
        itemsHref={itemsHref}
        termsHref={termsHref}
        sourcesHref="/live/sources"
        topReachHref={researchItemsHref(scope.params, { sort: "score", dir: "desc" })}
        lang={lang}
      />

      <section className="overview-pulse-section">
        <OverviewPulseTabs
          ariaLabel={tr(lang, "สัญญาณภาพรวม")}
          defaultValue="activity"
          items={pulseItems}
        />
      </section>

      <section className="overview-workbench-section">
        <OverviewDeepDiveTabs
          ariaLabel={tr(lang, "เวิร์กเบนช์วิเคราะห์เชิงลึก")}
          hashTargetMap={{ "#overview-featured": "featured" }} defaultValue="featured"
          items={workbenchItems}
        />
      </section>
    </section>
  );
}
