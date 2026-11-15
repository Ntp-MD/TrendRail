import Link from "next/link";

import { Bars, Donut, LineChart } from "@/components/live/charts";
import { formatScore, ItemRows } from "@/components/live/item-rows";
import { JobStatus } from "@/components/live/job-status";
import { getSummary, sourceLabel } from "@/lib/data/live";

export const dynamic = "force-dynamic";

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; platform?: string; job?: string; error?: string }>;
}) {
  const { q = "", platform = "all", job, error } = await searchParams;
  const data = await getSummary(q);

  const sources = Object.entries(data.bySource).sort((a, b) => b[1] - a[1]);
  const share: [string, number][] = sources;
  const compact = (value: number) =>
    new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

  const keywordCounts = new Map<string, number>();
  for (const item of data.items) {
    keywordCounts.set(item.keyword, (keywordCounts.get(item.keyword) ?? 0) + 1);
  }
  const topKeywords = [...keywordCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (platform !== "all") exportParams.set("source", platform);
  const exportQuery = exportParams.size ? `?${exportParams}` : "";
  const csvHref = `/api/export/items${exportQuery}`;
  const aiHref = `/api/export/analysis${exportQuery}`;

  const top = data.items
    .filter((item) => platform === "all" || item.source === platform)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 8);

  const scores = data.items
    .map((item) => Number(item.score) || 0)
    .filter((score) => score > 0)
    .sort((a, b) => b - a);
  const high = scores[0] ?? 0;
  const low = scores[scores.length - 1] ?? 0;
  const topItem = data.items[0];
  const latest = [...data.items]
    .sort((a, b) => (Date.parse(b.published || "") || 0) - (Date.parse(a.published || "") || 0))
    .slice(0, 3);

  function href(nextPlatform: string) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (nextPlatform !== "all") params.set("platform", nextPlatform);
    const query = params.toString();
    return `/live${query ? `?${query}` : ""}`;
  }

  return (
    <section className="page active" id="page-overview">
      <h2 className="visually-hidden">Overview</h2>
      {job ? <JobStatus jobId={Number(job)} /> : null}
      {error === "keyword" ? <div className="status err">กรุณาพิมพ์ keyword ก่อนกดค้นหา</div> : null}
      {error === "jobs_table" ? (
        <div className="status err">ยังไม่มีตาราง jobs — ให้รัน migration 20261111000000_jobs.sql</div>
      ) : null}
      <div className="page-actions">
        <a className="btn btn-ghost" href={csvHref}>
          ส่งออก CSV
        </a>
        <a className="btn btn-ghost" href={aiHref}>
          ส่งออกสำหรับ AI
        </a>
      </div>
      <div className="kpis">
        <div className="card kpi">
          <div className="label">
            <span>รายการที่เก็บไว้</span>
          </div>
          <div className="big">{data.total.toLocaleString("en-US")}</div>
          <div className="delta">
            <small>บันทึกใน Supabase · URL ไม่ซ้ำ</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">
            <span>คีย์เวิร์ด</span>
          </div>
          <div className="big">{data.keywords.toLocaleString("en-US")}</div>
          <div className="delta">
            <small>
              {topKeywords.length
                ? topKeywords.map(([keyword]) => keyword).join(" · ")
                : "ยังไม่มี keyword"}
            </small>
          </div>
        </div>
        <div className="card kpi kpi-donut">
          <div className="label">
            <span>สัดส่วนแหล่งข่าว</span>
          </div>
          <Donut share={share} />
        </div>
        <div className="card kpi kpi-top">
          <div className="label">
            <span>Reach สูงสุด</span>
          </div>
          <div className="big">{topItem ? formatScore(topItem) : "—"}</div>
          <div className="top-title">{topItem?.title ?? "—"}</div>
          <div className="delta">
            <small>{topItem ? `${sourceLabel(topItem.source)} · สูงสุดในขอบเขตนี้` : "—"}</small>
          </div>
        </div>
      </div>

      <div className="bottom">
        <div className="card">
          <div className="tbl-head">
            <h3>
              รายการเด่น ({top.length} จาก {data.total.toLocaleString("en-US")}
              {data.sampled ? " · ตัวอย่าง" : ""})
            </h3>
            <div className="tbl-tabs" role="tablist" aria-label="รายการเด่นตามแหล่งข่าว">
              <Link
                href={href("all")}
                className={platform === "all" ? "active" : ""}
                role="tab"
                aria-selected={platform === "all"}
              >
                ทั้งหมด
              </Link>
              {sources.map(([source]) => (
                <Link
                  key={source}
                  href={href(source)}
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
              href={`/live/items${q ? `?q=${encodeURIComponent(q)}` : ""}`}
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              ดูทั้งหมด →
            </Link>
          </div>
          <div className="tbl-scroll">
            {top.length ? (
              <ItemRows items={top} withSignal={false} />
            ) : (
              <div className="empty">ยังไม่มีข้อมูล — เริ่มเก็บข้อมูลด้วยปุ่มค้นหาด้านบน</div>
            )}
          </div>
        </div>
        <div className="side-stack">
          <div className="card">
            <div className="card-head">
              <h3>คำยอดนิยม (ตัวอย่าง)</h3>
              <span className="chart-note">
                {data.sampled
                  ? `${data.sampleSize.toLocaleString("en-US")} จาก ${data.total.toLocaleString("en-US")} รายการ`
                  : "ทุกรายการ"}
              </span>
              <Link
                className="btn btn-ghost"
                href="/live/terms"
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
                <div className="empty">ยังไม่มีคำที่พบบ่อย</div>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>บันทึกล่าสุด</h3>
              <Link
                className="btn btn-ghost"
                href="/live/items"
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                ทั้งหมด →
              </Link>
            </div>
            <ul className="latest-list">
              {latest.length ? (
                latest.map((item) => (
                  <li key={item.id ?? item.url}>
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                    <span>
                      {sourceLabel(item.source)}
                      {item.published
                        ? ` · ${new Date(item.published).toLocaleDateString("th-TH", {
                            day: "2-digit",
                            month: "short",
                          })}`
                        : ""}
                    </span>
                  </li>
                ))
              ) : (
                <li className="empty">ยังไม่มีรายการ — เริ่มเก็บข้อมูลก่อน</li>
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
            <div className="sub">จากรายการวิดีโอ</div>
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
                : "ยังไม่มีรายการที่มี reach"}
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
