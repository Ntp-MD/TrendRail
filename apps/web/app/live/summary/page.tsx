import type { Metadata } from "next";

import { ClientActions } from "@/components/summary/client-actions";
import { parseClientScope } from "@/lib/data/client-scope-config";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { logEvent } from "@/lib/log-event";
import type { Item } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TrendRail — สรุปสำหรับลูกค้า",
  robots: { index: false, follow: false },
};

const FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"];

function reach(item: Item): string {
  const score = Number(item.score) || 0;
  if (!score) return "—";
  const unit = item.metric && item.metric !== "none" ? ` ${item.metric}` : "";
  return score.toLocaleString("en-US") + unit;
}

function thaiDate(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric" });
}

export default async function ClientSummaryPage() {
  const scope = parseClientScope(process.env);

  const styles = (
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
    </>
  );

  if (!scope) {
    return (
      <>
        {styles}
        <main className="client-shell">
          <div className="client-card client-empty">
            <h1>ยังไม่ได้ตั้งค่าขอบเขตสำหรับลูกค้า</h1>
            <p>
              หน้านี้จะแสดงเฉพาะคีย์เวิร์ดที่เจ้าของกำหนด — ตั้งค่า <code>LIVE_CLIENT_KEYWORDS</code> (คั่นด้วย
              comma) บน deployment ของ live ก่อน แล้วรีเฟรชหน้านี้อีกครั้ง
            </p>
          </div>
        </main>
      </>
    );
  }

  logEvent("client_summary_view", { keywords: scope.keywords.length, days: scope.days });
  const data = await getSummary({ keywords: scope.keywords, days: scope.days });
  const latestAt = data.items.reduce<string | null>((latest, item) => {
    const value = item.created_at ?? null;
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);
  const featured = [...data.items]
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 8);
  const ideas = [...data.items]
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 4);
  const rangeLabel = scope.days ? `${scope.days} วันล่าสุด` : "ทั้งหมด";
  const generatedAt = thaiDate(new Date().toISOString());

  return (
    <>
      {styles}
      <main className="client-shell">
        <header className="client-header">
          <div className="client-brand">
            <span className="client-logo">TrendRail</span>
            <span className="client-for">สรุปสำหรับ {scope.name}</span>
          </div>
          <ClientActions />
        </header>
        <p className="client-meta">
          ช่วง {rangeLabel} · {scope.keywords.join(" · ")} · อัปเดตล่าสุด {thaiDate(latestAt) || "—"} ·
          จัดทำเมื่อ {generatedAt}
        </p>

        <section className="client-stats">
          <div className="client-stat">
            <b>{data.total.toLocaleString("en-US")}</b>
            <span>รายการที่เก็บไว้</span>
          </div>
          <div className="client-stat">
            <b>{data.keywords.toLocaleString("en-US")}</b>
            <span>คีย์เวิร์ด</span>
          </div>
          <div className="client-stat">
            <b>{Object.keys(data.bySource).length}</b>
            <span>แหล่งข่าว</span>
          </div>
          <div className="client-stat">
            <b>{data.metrics.views.toLocaleString("en-US")}</b>
            <span>ยอดวิวรวม</span>
          </div>
        </section>

        <section className="client-card">
          <div className="client-card-head">
            <h2>ไฮไลต์ที่ควรรู้</h2>
            <span>
              {featured.length} รายการจาก {data.total.toLocaleString("en-US")}
            </span>
          </div>
          {featured.length ? (
            <ol className="client-list">
              {featured.map((item) => (
                <li key={item.id ?? item.url}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                  <span>
                    {sourceLabel(item.source)}
                    {item.author ? ` · ${item.author}` : ""} · {reach(item)}
                    {item.published ? ` · ${thaiDate(item.published)}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="client-empty">ยังไม่มีรายการในช่วงนี้</p>
          )}
        </section>

        <div className="client-columns">
          <section className="client-card">
            <div className="client-card-head">
              <h2>คำที่พูดถึง</h2>
            </div>
            <div className="client-terms">
              {data.topTerms.length ? (
                data.topTerms.map(([word, count]) => (
                  <span className="client-term" key={word}>
                    {word} <b>{count}</b>
                  </span>
                ))
              ) : (
                <p className="client-empty">ยังไม่มีคำที่พบบ่อย</p>
              )}
            </div>
          </section>

          <section className="client-card">
            <div className="client-card-head">
              <h2>ไอเดียที่ต่อยอดได้</h2>
            </div>
            <ul className="client-list client-list-compact">
              {ideas.length ? (
                ideas.map((item, index) => (
                  <li key={item.id ?? item.url}>
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                    <span>
                      {FORMATS[index % FORMATS.length]} · {sourceLabel(item.source)}
                    </span>
                  </li>
                ))
              ) : (
                <li className="client-empty">ยังไม่มีไอเดียในช่วงนี้</li>
              )}
            </ul>
          </section>
        </div>

        <footer className="client-footer">
          <span>
            จัดทำโดย ITOPPLUS · ข้อมูลจากการเก็บแบบ manual · ครอบคลุม {scope.keywords.length} คีย์เวิร์ด
          </span>
          <a href="/privacy">ความเป็นส่วนตัวและคุกกี้</a>
        </footer>
      </main>
    </>
  );
}
