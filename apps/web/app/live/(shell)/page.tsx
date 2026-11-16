import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { Bars, LineChart } from "@/components/live/charts";
import { ContextBar } from "@/components/live/context-bar";
import { FetchStrip } from "@/components/live/fetch-strip";
import { formatScore, ItemRows } from "@/components/live/item-rows";
import { JobStatus } from "@/components/live/job-status";
import { NewSinceVisit } from "@/components/live/new-since";
import { SavedViews } from "@/components/live/saved-views";
import { getSummary, listProfiles, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import type { Profile } from "@/lib/types";
import { isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";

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
    job?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const writable = isWritable();
  const platform = sp.platform ?? "all";
  const job = sp.job;
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  const workspaceContext = await getWorkspaceContext();
  // Search Now lives on the overview only (owner decision 2026-11-16); other pages keep filters.
  let profiles: Profile[] = [];
  if (writable) {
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
      <FetchStrip profiles={profiles} enabled={writable} />
      {job ? <JobStatus jobId={Number(job)} /> : null}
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

      <ContextBar action="/live" scope={scope} keywordOptions={keywordOptions} total={data.total} />
      <SavedViews action="/live" workspaceId={workspaceContext.workspace?.workspaceId ?? ""} />

      <div className="context-links">
        <Link className="btn btn-ghost" href={itemsHref}>
          <T th="รายการทั้งหมด" />
        </Link>
        <Link className="btn btn-ghost" href={termsHref}>
          <T th="คำยอดนิยม" />
        </Link>
        <Link className="btn btn-ghost" href={ideasHref}>
          <T th="ไอเดียคอนเทนต์" />
        </Link>
        <a className="btn btn-ghost" href={csvHref}>
          <T th="ส่งออก CSV" />
        </a>
        <a className="btn btn-ghost" href={aiHref}>
          <T th="ส่งออกสำหรับ AI" />
        </a>
      </div>

      <div className="snapshot-stats">
        <span className="snapshot-stat">
          <b>{data.total.toLocaleString("en-US")}</b> <T th="รายการ" />
        </span>
        <span className="snapshot-stat">
          <b>{data.keywords.toLocaleString("en-US")}</b> <T th="คีย์เวิร์ด" />
        </span>
        <span className="snapshot-stat">
          <b>{sources.length}</b> <T th="แหล่งข่าว" />
        </span>
        <span className="snapshot-stat">
          <T th="ยอดวิวรวม" /> <b>{compact(data.metrics.views)}</b>
        </span>
      </div>

      <NewSinceVisit items={slimItems} scopeKey={scopeKey} />

      <div className="bottom">
        <div className="card">
          <div className="tbl-head">
            <h3>
              {tr(lang, "รายการเด่น")} ({top.length} / {data.total.toLocaleString("en-US")}
              {data.sampled ? ` · ${tr(lang, "ตัวอย่าง")}` : ""})
            </h3>
            <div className="tbl-tabs" role="tablist" aria-label={tr(lang, "รายการเด่น")}>
              <Link
                href={platformHref("all")}
                className={platform === "all" ? "active" : ""}
                role="tab"
                aria-selected={platform === "all"}
              >
                <T th="ทั้งหมด" />
              </Link>
              {sources.map(([source]) => (
                <Link
                  key={source}
                  href={platformHref(source)}
                  className={platform === source ? "active" : ""}
                  role="tab"
                  aria-selected={platform === source}
                >
                  {sourceLabel(source)}
                </Link>
              ))}
            </div>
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

      <div className="mid">
        <div className="card chart-card">
          <div className="card-head">
            <h3>
              <T th="จำนวนรายการตามแหล่งข่าว" />
            </h3>
            <span className="chart-note">
              {trTemplate(lang, "{count} รายการ", { count: data.total.toLocaleString("en-US") })} ·{" "}
              {compact(data.metrics.views)} <T th="วิว" /> · {compact(data.metrics.plays)}{" "}
              <T th="เพลย์" /> · {compact(data.metrics.likes)} <T th="ไลก์" />
            </span>
          </div>
          <Bars share={share} lang={lang} />
        </div>
        <div className="mid-side">
          <div className="card inv">
            <div className="label">
              <span>
                <T th="ยอดวิวรวม" />
              </span>
            </div>
            <div className="amount">{compact(data.metrics.views)}</div>
            <div className="sub">
              <T th="จากรายการวิดีโอในขอบเขตนี้" />
            </div>
          </div>
          <div className="card inv">
            <div className="label">
              <span>
                <T th="คำยอดนิยม" />
              </span>
            </div>
            <div className="amount">
              {trTemplate(lang, "{count} คำ", { count: String(data.topTerms.length) })}
            </div>
            <div className="sub">
              <T th="หลังตัด stopwords" />
            </div>
          </div>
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
