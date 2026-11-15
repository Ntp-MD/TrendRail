import Link from "next/link";

import { Bars, LineChart } from "@/components/live/charts";
import { formatScore, ItemRows } from "@/components/live/item-rows";
import { JobStatus } from "@/components/live/job-status";
import { NewSinceVisit } from "@/components/live/new-since";
import { getSummary, listProfiles, sourceLabel } from "@/lib/data/live";
import type { Profile } from "@/lib/types";
import { isWritable } from "@/lib/variant";

export const dynamic = "force-dynamic";

const RANGES: [number, string][] = [
  [7, "7 วัน"],
  [30, "30 วัน"],
  [0, "ทั้งหมด"],
];

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    profile?: string;
    days?: string;
    platform?: string;
    job?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const days = Number(sp.days) || 0;
  const platform = sp.platform ?? "all";
  const job = sp.job;
  const writable = isWritable();

  let profiles: Profile[] = [];
  if (writable) {
    try {
      profiles = await listProfiles();
    } catch {
      // Profiles are optional: keyword-only scope still works.
    }
  }
  const profile =
    profiles.find((row) => String(row.id) === sp.profile || row.name === sp.profile) ?? null;
  const keywords = !q && profile ? (profile.keywords ?? []) : [];

  const data = await getSummary({ q, days, keywords });

  const scopeParams = new URLSearchParams();
  if (q) scopeParams.set("q", q);
  if (days) scopeParams.set("days", String(days));
  const scopeQuery = scopeParams.size ? `?${scopeParams}` : "";
  const itemsHref = `/live/items${scopeQuery}`;
  const termsHref = `/live/terms${scopeQuery}`;
  const ideasHref = `/live/ideas${scopeQuery}`;

  const exportParams = new URLSearchParams(scopeParams);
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
      ...profiles.flatMap((row) => row.keywords ?? []),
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
  const ideas = [...data.items]
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 4);

  const scores = data.items
    .map((item) => Number(item.score) || 0)
    .filter((score) => score > 0)
    .sort((a, b) => b - a);
  const high = scores[0] ?? 0;
  const low = scores[scores.length - 1] ?? 0;

  const scopeName = q || profile?.name || "ทุกคีย์เวิร์ด";
  const rangeName = RANGES.find(([value]) => value === days)?.[1] ?? "ทั้งหมด";
  const scopeKey = `${profile?.id ?? "all"}|${q}|${days}`;

  function platformHref(next: string) {
    const params = new URLSearchParams(scopeParams);
    if (sp.profile) params.set("profile", sp.profile);
    if (next !== "all") params.set("platform", next);
    const query = params.toString();
    return `/live${query ? `?${query}` : ""}`;
  }

  return (
    <section className="page active" id="page-overview">
      <h2 className="visually-hidden">ภาพรวม</h2>
      {job ? <JobStatus jobId={Number(job)} /> : null}
      {sp.error === "keyword" ? <div className="status err">กรุณาพิมพ์ keyword ก่อนกดค้นหา</div> : null}
      {sp.error === "jobs_table" ? (
        <div className="status err">ยังไม่มีตาราง jobs — ให้รัน migration 20261111000000_jobs.sql</div>
      ) : null}

      <form className="context-bar" action="/live" method="get">
        {profiles.length ? (
          <label>
            ลูกค้า / โปรไฟล์
            <select name="profile" defaultValue={profile ? String(profile.id ?? profile.name) : ""}>
              <option value="">ทุกโปรไฟล์</option>
              {profiles.map((row) => (
                <option key={row.id ?? row.name} value={row.id ?? row.name}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          คีย์เวิร์ด
          <input name="q" list="home-keywords" defaultValue={q} placeholder="ทุกคีย์เวิร์ด" />
        </label>
        <datalist id="home-keywords">
          {keywordOptions.map((keyword) => (
            <option key={keyword} value={keyword} />
          ))}
        </datalist>
        <label>
          ช่วงเวลา
          <select name="days" defaultValue={String(days)}>
            {RANGES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" type="submit">
          ใช้ตัวกรอง
        </button>
        <Link className="btn btn-ghost" href="/live">
          ล้าง
        </Link>
        <span className="context-scope">
          กำลังดู <b>{scopeName}</b> · {rangeName} · {data.total.toLocaleString("en-US")} รายการ
        </span>
      </form>

      <div className="context-links">
        <Link className="btn btn-ghost" href={itemsHref}>
          รายการทั้งหมด
        </Link>
        <Link className="btn btn-ghost" href={termsHref}>
          คำยอดนิยม
        </Link>
        <Link className="btn btn-ghost" href={ideasHref}>
          ไอเดียคอนเทนต์
        </Link>
        <a className="btn btn-ghost" href={csvHref}>
          ส่งออก CSV
        </a>
        <a className="btn btn-ghost" href={aiHref}>
          ส่งออกสำหรับ AI
        </a>
      </div>

      <div className="snapshot-stats">
        <span className="snapshot-stat">
          <b>{data.total.toLocaleString("en-US")}</b> รายการ
        </span>
        <span className="snapshot-stat">
          <b>{data.keywords.toLocaleString("en-US")}</b> คีย์เวิร์ด
        </span>
        <span className="snapshot-stat">
          <b>{sources.length}</b> แหล่งข่าว
        </span>
        <span className="snapshot-stat">
          ยอดวิวรวม <b>{compact(data.metrics.views)}</b>
        </span>
      </div>

      <NewSinceVisit items={slimItems} scopeKey={scopeKey} />

      <div className="bottom">
        <div className="card">
          <div className="tbl-head">
            <h3>
              รายการเด่น ({top.length} จาก {data.total.toLocaleString("en-US")}
              {data.sampled ? " · ตัวอย่าง" : ""})
            </h3>
            <div className="tbl-tabs" role="tablist" aria-label="รายการเด่นตามแหล่งข่าว">
              <Link
                href={platformHref("all")}
                className={platform === "all" ? "active" : ""}
                role="tab"
                aria-selected={platform === "all"}
              >
                ทั้งหมด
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
              ดูทั้งหมด →
            </Link>
          </div>
          <div className="tbl-scroll">
            {top.length ? (
              <ItemRows items={top} withSignal={false} />
            ) : (
              <div className="empty">ยังไม่มีข้อมูลในขอบเขตนี้ — ลองขยายช่วงเวลาหรือล้างตัวกรอง</div>
            )}
          </div>
        </div>
        <div className="side-stack">
          <div className="card">
            <div className="card-head">
              <h3>คำยอดนิยม</h3>
              <Link
                className="btn btn-ghost"
                href={termsHref}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                ดูทั้งหมด →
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
                <div className="empty">ยังไม่มีคำที่พบบ่อยในขอบเขตนี้</div>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>ไอเดียจากรายการจริง</h3>
              <Link
                className="btn btn-ghost"
                href={ideasHref}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                ดูทั้งหมด →
              </Link>
            </div>
            <ul className="latest-list">
              {ideas.length ? (
                ideas.map((item) => (
                  <li key={item.id ?? item.url}>
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                    <span>
                      {sourceLabel(item.source)} · {formatScore(item)}
                    </span>
                  </li>
                ))
              ) : (
                <li className="empty">ยังไม่มีรายการให้ต่อยอด</li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="mid">
        <div className="card chart-card">
          <div className="card-head">
            <h3>จำนวนรายการตามแหล่งข่าว</h3>
            <span className="chart-note">
              {data.total.toLocaleString("en-US")} รายการ · {compact(data.metrics.views)} วิว ·{" "}
              {compact(data.metrics.plays)} เพลย์ · {compact(data.metrics.likes)} ไลก์
            </span>
          </div>
          <Bars share={share} />
        </div>
        <div className="mid-side">
          <div className="card inv">
            <div className="label">
              <span>ยอดวิวรวม</span>
            </div>
            <div className="amount">{compact(data.metrics.views)}</div>
            <div className="sub">จากรายการวิดีโอในขอบเขตนี้</div>
          </div>
          <div className="card inv">
            <div className="label">
              <span>คำยอดนิยม</span>
            </div>
            <div className="amount">{data.topTerms.length} คำ</div>
            <div className="sub">หลังตัด stopwords</div>
          </div>
        </div>
      </div>

      <div className="extra">
        <div className="card">
          <div className="card-head">
            <h3>การกระจายของ Reach</h3>
            <span className="chart-note">
              {scores.length
                ? data.sampled
                  ? `ตัวอย่าง ${data.sampleSize.toLocaleString("en-US")} จาก ${data.total.toLocaleString("en-US")} · ${low.toLocaleString("en-US")}–${high.toLocaleString("en-US")}`
                  : `${scores.length}/${data.total} รายการที่มี reach · ${low.toLocaleString("en-US")}–${high.toLocaleString("en-US")}`
                : "ยังไม่มีรายการที่มี reach ในขอบเขตนี้"}
            </span>
          </div>
          <div className="line-box">
            <LineChart values={data.items.map((item) => Number(item.score) || 0)} />
          </div>
          <div className="metric-grid" style={{ marginTop: 12 }}>
            <div className="m">
              <b>{high.toLocaleString("en-US")}</b>
              <span>Reach สูงสุด</span>
            </div>
            <div className="m">
              <b>{low.toLocaleString("en-US")}</b>
              <span>Reach ต่ำสุด</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
