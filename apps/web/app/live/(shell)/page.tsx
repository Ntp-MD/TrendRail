import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { Bars, LineChart } from "@/components/live/charts";
import { ContextBar } from "@/components/live/context-bar";
import { FetchStrip } from "@/components/live/fetch-strip";
import { GetStartedCard } from "@/components/live/get-started";
import { formatScore, ItemRows } from "@/components/live/item-rows";
import { NewSinceVisit } from "@/components/live/new-since";
import { SubmitButton } from "@/components/submit-button";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { listDevicesForSession } from "@/lib/agent/devices";
import { generateConclusion, generateSwotAction, regenerateConclusion } from "@/lib/ai/actions";
import { conclusionScopeKey, getBusinessProfile, getConclusion, getSwot } from "@/lib/ai/store";
import { isDeviceOnline } from "@/lib/data/jobs";
import { getSummary, listProfiles, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { getSourceConnections, pickerSources } from "@/lib/data/source-connections";
import { getStartProgress } from "@/lib/get-started";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { MOCK_INTEGRATION_SETTINGS, MOCK_SOURCE_CONNECTIONS } from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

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
  }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const deviceAgentEnabled = isDeviceAgentEnabled();
  // Mockup reads fixed fixtures; prod reads workspace-scoped rows written by the worker.
  const workspaceId = preview ? null : await activeWorkspaceId();
  const statuses = preview ? MOCK_SOURCE_CONNECTIONS : await getSourceConnections(workspaceId);
  // The owner's enable/disable flags decide which sources Search Now may run.
  const settings = preview
    ? MOCK_INTEGRATION_SETTINGS
    : workspaceId
      ? await getIntegrationSettings(workspaceId)
      : [];
  const enabled: Record<string, boolean> = Object.fromEntries(
    settings.map((row) => [row.sourceId, row.enabled]),
  );
  const pickerList = pickerSources(statuses, enabled);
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
  const itemsHref = `/live/items${scopeQuery}`;
  const termsHref = `/live/terms${scopeQuery}`;
  const ideasHref = `/live/ideas${scopeQuery}`;

  const exportParams = new URLSearchParams(scopeParams);
  if (!scope.keyword && scope.keywords.length) {
    exportParams.delete("profile");
    exportParams.set("keywords", scope.keywords.join(","));
  }
  if (platform !== "all") exportParams.set("source", platform);
  if (days) {
    const from = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    exportParams.set("from", from);
  }
  const exportQuery = exportParams.size ? `?${exportParams}` : "";
  const csvHref = `/api/export/items${exportQuery}`;
  const aiHref = `/api/export/analysis${exportQuery}`;

  const sources = Object.entries(data.bySource).sort((a, b) => b[1] - a[1]);
  const share: [string, number][] = sources;
  const compact = (value: number) =>
    new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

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
  const slimItems = latest.slice(0, 50).map((item) => ({
    id: item.id,
    title: item.title,
    url: item.url,
    source: item.source,
    sourceLabel: sourceLabel(item.source),
    created_at: item.created_at,
  }));

  const top = data.items
    .filter((item) => platform === "all" || item.source === platform)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 6);
  const ideas = [
    ...new Map(
      [...data.items]
        .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
        .map((item) => [item.id ?? item.url ?? item.title, item] as const),
    ).values(),
  ].slice(0, 4);

  const scores = data.items
    .map((item) => Number(item.score) || 0)
    .filter((score) => score > 0)
    .sort((a, b) => b - a);
  const high = scores[0] ?? 0;
  const low = scores[scores.length - 1] ?? 0;

  const scopeKey = `${scope.profile?.id ?? "all"}|${q}|${days}`;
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
            list: async () => {
              const { data } = await supabaseAdmin()
                .from("agent_devices")
                .select("id,label,user_id,workspace_id,paused,revoked_at,last_seen_at,app_version");
              return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
                id: String(row.id),
                label: String(row.label ?? "Unnamed device"),
                ownerUserId: String(row.user_id ?? ""),
                workspaceId: String(row.workspace_id ?? ""),
                paused: Boolean(row.paused),
                revoked: Boolean(row.revoked_at),
                lastSeenAt: typeof row.last_seen_at === "string" ? row.last_seen_at : null,
                appVersion: String(row.app_version ?? ""),
                sources: [],
              }));
            },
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
  const [swot, businessProfile] = await Promise.all([getSwot(aiScopeKey), getBusinessProfile()]);
  // Get Started checklist: item presence comes from the summary already loaded.
  const startProgress = await getStartProgress(data.total > 0);

  // SWOT generation is editor and above (items.manage). Mockup/legacy-owner
  // mode has no workspace gate, so the button stays enabled there (offline).
  const canSwot =
    !workspaceContext.enabled ||
    can(
      workspaceContext.workspace?.role ?? null,
      "items.manage",
      workspaceContext.workspace?.isOwner ?? false,
    );

  function platformHref(next: string) {
    const params = new URLSearchParams(scopeParams);
    if (next !== "all") params.set("platform", next);
    const query = params.toString();
    return `/live${query ? `?${query}` : ""}`;
  }

  return (
    <section className="page active" id="page-overview">
      <h2 className="visually-hidden">
        <T th="ภาพรวม" />
      </h2>
      <FetchStrip
        sources={pickerList}
        profiles={profiles}
        enabled={writable}
        preview={preview}
        devices={pairedDevices}
        deviceAgentEnabled={deviceAgentEnabled}
      />
      {sp.error === "keyword" ? (
        <div className="status err">
          <T th="กรุณาพิมพ์ keyword ก่อนกดค้นหา" />
        </div>
      ) : null}
      {sp.error === "jobs_table" ? (
        <div className="status err">
          <T th="ยังไม่มีตาราง jobs — ให้รัน migration 20261111000000_jobs.sql" />
        </div>
      ) : null}

      <div className="overview-filters">
        <h3>
          <T th="ตัวกรองข้อมูล" />
        </h3>
        <ContextBar
          action="/live"
          scope={scope}
          keywordOptions={keywordOptions}
          total={data.total}
        />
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
      </div>

      <dl className="snapshot-stats overview-stats">
        <div className="snapshot-stat">
          <dt>
            <T th="รายการทั้งหมด" />
          </dt>
          <dd>{data.total.toLocaleString("en-US")}</dd>
        </div>
        <div className="snapshot-stat">
          <dt>
            <T th="คีย์เวิร์ด" />
          </dt>
          <dd>{data.keywords.toLocaleString("en-US")}</dd>
        </div>
        <div className="snapshot-stat">
          <dt>
            <T th="แหล่งข่าว" />
          </dt>
          <dd>{sources.length}</dd>
        </div>
        <div className="snapshot-stat">
          <dt>
            <T th="ยอดวิวรวม" />
          </dt>
          <dd>{compact(data.metrics.views)}</dd>
        </div>
      </dl>

      <NewSinceVisit items={slimItems} scopeKey={scopeKey} />
      <GetStartedCard progress={startProgress} />

      <div className="bottom overview-content">
        <div className="card overview-featured">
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
              className="btn btn-ghost"
              href={itemsHref}
              style={{ padding: "6px 12px", fontSize: 12 }}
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
        <div className="side-stack">
          <div className="card">
            <div className="card-head">
              <h3>
                <T th="คำยอดนิยม" />
              </h3>
              <Link
                className="btn btn-ghost"
                href={termsHref}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                <T th="ดูทั้งหมด →" />
              </Link>
            </div>
            <div className="terms">
              {data.topTerms.length ? (
                data.topTerms.map(([word, count]) => (
                  <span className="term" key={word}>
                    {word}
                    <b>{count}</b>
                  </span>
                ))
              ) : (
                <div className="empty">
                  <T th="ยังไม่มีคำที่พบบ่อยในขอบเขตนี้" />
                </div>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>
                <T th="ไอเดียจากรายการจริง" />
              </h3>
              <Link
                className="btn btn-ghost"
                href={ideasHref}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                <T th="ดูทั้งหมด →" />
              </Link>
            </div>
            <ul className="latest-list">
              {ideas.length ? (
                ideas.map((item) => (
                  <li key={`${item.id ?? item.url ?? item.title}`}>
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                    <span>
                      {sourceLabel(item.source)} · {formatScore(item)}
                    </span>
                  </li>
                ))
              ) : (
                <li className="empty">
                  <T th="ยังไม่มีรายการให้ต่อยอด" />
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="overview-analysis">
        <div className="card analysis-card">
          <div className="card-head">
            <h3>
              <T th="สรุป AI" />
            </h3>
            {writable ? (
              <form action={ai.conclusion ? regenerateConclusion : generateConclusion}>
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
                  className="btn btn-ghost"
                  pendingTh="กำลังสร้าง…"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th={ai.conclusion ? "สร้างสรุปใหม่" : "สร้างสรุป"} />
                </SubmitButton>
              </form>
            ) : null}
          </div>
          {ai.conclusion ? (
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
            {canSwot ? (
              <form action={generateSwotAction}>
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
                  className="btn btn-ghost"
                  pendingTh="กำลังวิเคราะห์…"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th={swot ? "วิเคราะห์ SWOT ใหม่" : "วิเคราะห์ SWOT"} />
                </SubmitButton>
              </form>
            ) : (
              <span className="chart-note">
                <T th="ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้" />
              </span>
            )}
          </div>
          {!businessProfile ? (
            <p className="chart-note" style={{ margin: "0 0 8px" }}>
              <T th="ยังไม่มี Business Profile — " />
              <Link href="/live/settings?section=business">
                <T th="ไปกรอกใน Settings" />
              </Link>
            </p>
          ) : null}
          {swot ? (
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
          ) : (
            <div className="empty">
              <T th="ยังไม่มี SWOT ในขอบเขตนี้ — กดวิเคราะห์ SWOT เพื่อเริ่มต้น" />
            </div>
          )}
        </div>
      </div>

      <div className="mid">
        <div className="card chart-card">
          <div className="card-head">
            <h3>
              <T th="จำนวนรายการตามแหล่งข่าว" />
            </h3>
            <span className="chart-note">
              {trTemplate(lang, "{count} รายการ", { count: data.total.toLocaleString("en-US") })} ·{" "}
              {compact(data.metrics.plays)} <T th="เพลย์" /> · {compact(data.metrics.likes)}{" "}
              <T th="ไลก์" />
            </span>
          </div>
          <Bars share={share} lang={lang} />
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
            <div className="metric-grid" style={{ marginTop: 12 }}>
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
    </section>
  );
}
