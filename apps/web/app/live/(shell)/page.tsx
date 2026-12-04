import Link from "next/link";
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
import { MarketBriefPreview } from "@/components/live/market-brief-preview";
import { MarketCheck } from "@/components/live/market-check";
import { OverviewBrief, OverviewSources, OverviewStory } from "@/components/live/overview-brief";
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
import { appVariant, dailyCompetitorChecksAvailable, isWritable } from "@/lib/variant";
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
    parts.push(`${tr(lang, "อัปเดตล่าสุด")} ${meta.generatedAt.slice(0, 10)}`);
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
  const lang = await getLang();
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const deviceAgentEnabled = isDeviceAgentEnabled();
  // Mockup reads fixed fixtures; prod reads workspace-scoped rows written by the worker.
  const workspaceId = preview ? null : await activeWorkspaceId();
  const searchSources = await getSearchSources(workspaceId);
  const pickerList = deviceAgentEnabled
    ? searchSources.pickerList
    : searchSources.pickerList.filter((source) => isInlineSource(source.key));
  const platform = sp.platform ?? "all";
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  // Search Now lives on the overview only (owner decision 2026-11-16); other pages keep filters.
  let profiles: Profile[] = [];
  if (writable || preview) {
    try {
      profiles = await listProfiles();
    } catch {
      // Profiles table missing: keyword-only search form.
    }
  }
  const q = scope.keyword;
  const days = scope.days;
  const data = await getSummary({ q, days, keywords: scope.keywords });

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

  const aiScopeKey = conclusionScopeKey({
    keyword: scope.keyword,
    keywords: scope.keywords,
    days,
  });
  const ai = await getConclusion(aiScopeKey);
  // SWOT shares the conclusion scope fingerprint; the profile nudge shows when
  // no profile is saved (generation still works — generic fallback).
  const workspaceContext = await getWorkspaceContext();
  const pairedDevices =
    deviceAgentEnabled && writable
      ? (
          await listDevicesForSession({
            list: (workspaceId) => listAgentDevices(workspaceId, false),
            session: {
              userId: workspaceContext.accountId ?? "",
              workspaceId: workspaceContext.workspace?.workspaceId ?? null,
              membershipActive: Boolean(workspaceContext.workspace),
              isOwner: Boolean(workspaceContext.workspace?.isOwner),
            },
          })
        ).map((device) => ({
          ...device,
          online: isDeviceOnline(device.lastSeenAt, Date.now()),
        }))
      : [];
  const [
    { swot, meta: swotMeta },
    businessProfile,
    leadBriefResult,
    leadTodos,
    leadHistory,
    leadChatQuota,
    leadCronQuota,
  ] = await Promise.all([
    getSwotWithMeta(aiScopeKey),
    getBusinessProfile(),
    readLatestBriefSnapshot(),
    listWorkspaceTodos(),
    readRailConversationHistory(30),
    readBucketQuota("chat").catch(() => ({ used: 0, limit: 150, remaining: 150 })),
    readBucketQuota("cron").catch(() => ({ used: 0, limit: 60, remaining: 60 })),
    preview ? Promise.resolve() : touchWorkspaceActivity(),
  ]);
  const leadReadiness = preview
    ? sp["get-started"] === "1"
      ? "missing"
      : "ready"
    : assessPersonaReadiness(businessProfile);
  const canWriteLead =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));
  const marketContext =
    workspaceId && !preview
      ? await Promise.all([
          getIntegrationSettings(workspaceId).catch(() => []),
          readCompetitorsResult(),
          readLatestMarketBriefRun(workspaceId),
          readCompetitorUrlTargets(workspaceId).catch(() => null),
        ])
      : null;
  const pilotTargets = marketContext?.[3] ?? null;
  const integrationSettings = marketContext?.[0] ?? [];
  const competitorRecords = marketContext?.[1] ?? { status: "empty" as const };
  const latestMarketBrief = marketContext?.[2] ?? null;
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
  const marketDecisions =
    workspaceId && !preview ? await readMarketCandidateDecisions(workspaceId) : new Map();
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
  // Get Started checklist: item presence comes from the summary already loaded.
  const startProgress = await getStartProgress(data.total > 0);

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
  const controls = (
    <div className="card overview-command">
      <div className="overview-collect" id="overview-collect" tabIndex={-1}>
        <FetchStrip
          sources={pickerList}
          profiles={profiles.filter((profile) => canSearchSources(profile.sources, pickerList))}
          enabled={canCollect}
          preview={preview}
          devices={pairedDevices}
          deviceAgentEnabled={deviceAgentEnabled}
        />
      </div>

      <div className="overview-filters" id="overview-filters" tabIndex={-1}>
        <div className="overview-filters-head">
          <h3>
            <T th="ตัวกรองข้อมูล" />
          </h3>
          {canExport || preview ? (
            <div className="overview-tools">
              <div className="overview-exports">
                {preview ? (
                  <>
                    <button className="btn btn-ghost" type="button" disabled>
                      <T th="ส่งออก CSV" />
                    </button>
                    <button className="btn btn-ghost" type="button" disabled>
                      <T th="ส่งออกสำหรับ AI" />
                    </button>
                  </>
                ) : (
                  <>
                    <a className="btn btn-ghost" href={csvHref}>
                      <T th="ส่งออก CSV" />
                    </a>
                    <a className="btn btn-ghost" href={aiHref}>
                      <T th="ส่งออกสำหรับ AI" />
                    </a>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
        <ContextBar
          action="/live"
          scope={scope}
          keywordOptions={keywordOptions}
          total={data.total}
        />
      </div>
    </div>
  );

  return (
    <section className="page active" id="page-overview">
      <h2 className="visually-hidden">
        <T th="ภาพรวม" />
      </h2>
      <div className="overview-lead">
        <CollectionActivity data={data} lang={lang} itemsHref={itemsHref} />
        <div className="overview-highlights">
          <OverviewSources data={data} sources={sources} lang={lang} />
          <OverviewStory
            latest={latest[0]}
            sampled={Boolean(data.sampled)}
            scoped={Boolean(q || scope.profile || days)}
            collect={canCollect || preview}
            lang={lang}
          />
        </div>
      </div>
      <OverviewBrief
        data={data}
        sources={sources}
        itemsHref={itemsHref}
        termsHref={termsHref}
        sourcesHref="/live/sources"
        topReachHref={researchItemsHref(scope.params, { sort: "score", dir: "desc" })}
        filters={`${scope.keyword || scope.profile?.name || tr(lang, "ทุกคีย์เวิร์ด")} · ${days ? trTemplate(lang, "{count} วัน", { count: String(days) }) : tr(lang, "ทุกช่วงเวลา")}`}
        collect={canCollect || preview}
        lang={lang}
      />
      <LeadStudio
        supportAvailable={preview || writable}
        lang={lang}
        preview={preview}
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
      <details className="compact-disclosure overview-evidence-drawer">
        <summary>
          {lang === "th" ? "ดูหลักฐานดิบและข้อมูลย้อนหลังทั้งหมด" : "View raw evidence & legacy tables"}
        </summary>
        <div className="bottom overview-content">
          <div className="overview-desk">
            {!data.total && controls}
            <div className="card table-panel overview-featured" id="overview-featured">
              <div className="tbl-head">
                <h3>
                  {tr(lang, "รายการเด่น")} ({top.length} / {data.total.toLocaleString("en-US")}
                  {data.sampled ? ` · ${tr(lang, "ตัวอย่าง")}` : ""})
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
                  <T th="ดูทั้งหมด →" />
                </Link>
              </div>
              <div className="tbl-scroll">
                {top.length ? (
                  <ItemRows items={top} withSignal={false} lang={lang} />
                ) : (
                  <div className="empty">
                    <T th="ยังไม่มีข้อมูลในขอบเขตนี้ — ลองขยายช่วงเวลาหรือล้างตัวกรอง" />
                  </div>
                )}
              </div>
            </div>
            {preview && <MarketBriefPreview th={lang === "th"} />}
            {workspaceId && (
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
            )}
            {workspaceId && pilotTargets && confirmedMarketCompetitors.length > 0 && (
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
            )}
            {(preview || workspaceId) && businessProfile && (
              <MarketBrief
                products={businessProfile.products}
                audience={businessProfile.audience}
                items={data.items}
                th={lang === "th"}
              />
            )}
          </div>
          <aside className="side-stack">
            <div className="card">
              <div className="card-head">
                <h3>
                  <T th="คำยอดนิยม" />
                </h3>
                <Link href={termsHref} className="btn btn-ghost btn-sm">
                  <T th="ดูทั้งหมด →" />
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

        {data.total > 0 && controls}
        <GetStartedCard progress={startProgress} />
        <div className="overview-analysis">
          <div className="card analysis-card">
            <div className="card-head">
              <h3>
                <T th="สรุป AI" />
              </h3>
              {canSwot || preview ? (
                <ProcessForm
                  action={
                    preview ? undefined : ai.conclusion ? regenerateConclusion : generateConclusion
                  }
                  title="กำลังสร้างสรุป AI…"
                  subtitle="กำลังรวบรวมรายการและสรุปประเด็นหลักด้วย AI"
                >
                  {!preview && (
                    <small>
                      {lang === "th"
                        ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง"
                        : "Uses one server AI credit."}
                    </small>
                  )}
                  <input type="hidden" name="keyword" value={scope.keyword} />
                  {scope.profile ? (
                    <input
                      type="hidden"
                      name="profile"
                      value={String(scope.profile.id ?? scope.profile.name)}
                    />
                  ) : null}
                  <input type="hidden" name="days" value={String(days)} />
                  <SubmitButton
                    disabled={preview}
                    pendingTh="กำลังสร้าง…"
                    className="btn btn-ghost btn-sm"
                  >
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
                <details className="compact-disclosure">
                  <summary>{tr(lang, "ดูข้อค้นพบทั้งหมด")}</summary>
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
                </details>
              </>
            ) : (
              <div className="empty">
                <T th="ยังไม่มีสรุป AI ในขอบเขตนี้ — กดสร้างสรุปเพื่อเริ่มต้น" />
              </div>
            )}
          </div>

          <div className="card analysis-card">
            <div className="card-head">
              <h3>
                <T th="SWOT" />
              </h3>
              {canSwot || preview ? (
                <ProcessForm
                  action={preview ? undefined : generateSwotAction}
                  title="กำลังวิเคราะห์…"
                  subtitle="กำลังวิเคราะห์จุดแข็ง จุดอ่อน โอกาส และอุปสรรคจากข้อมูลที่เก็บไว้"
                >
                  {!preview && (
                    <small>
                      {lang === "th"
                        ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง"
                        : "Uses one server AI credit."}
                    </small>
                  )}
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
                  <SubmitButton
                    disabled={preview}
                    pendingTh="กำลังวิเคราะห์…"
                    className="btn btn-ghost btn-sm"
                  >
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
                <T th="ยังไม่มี Business Profile — " />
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
                <details className="compact-disclosure">
                  <summary>{tr(lang, "ดู SWOT ทั้งหมด")}</summary>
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
                </details>
              </>
            ) : (
              <div className="empty">
                <T th="ยังไม่มี SWOT ในขอบเขตนี้ — กดวิเคราะห์ SWOT เพื่อเริ่มต้น" />
              </div>
            )}
          </div>
        </div>

        <div className="extra">
          <div className="card">
            <div className="card-head">
              <h3>
                <T th="การกระจายของ Reach" />
              </h3>
              <span className="chart-note">
                {scores.length
                  ? data.sampled
                    ? `${trTemplate(lang, "ตัวอย่าง {sample} จาก {total}", {
                        sample: data.sampleSize.toLocaleString("en-US"),
                        total: data.total.toLocaleString("en-US"),
                      })} · ${low.toLocaleString("en-US")}–${high.toLocaleString("en-US")}`
                    : `${trTemplate(lang, "{count}/{total} รายการที่มี reach", {
                        count: String(scores.length),
                        total: String(data.total),
                      })} · ${low.toLocaleString("en-US")}–${high.toLocaleString("en-US")}`
                  : tr(lang, "ยังไม่มีรายการที่มี reach ในขอบเขตนี้")}
              </span>
            </div>
            <div className="line-box">
              <LineChart values={data.items.map((item) => Number(item.score) || 0)} />
            </div>
            {/* One empty message is enough: the chart body already says there are no scored items. */}
            {scores.length ? (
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
            ) : null}
          </div>
        </div>
      </details>
    </section>
  );
}
