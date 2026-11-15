import type { Metadata } from "next";
import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { ClientActions } from "@/components/summary/client-actions";
import { getSummary, sourceLabel } from "@/lib/data/live";
import type { Item } from "@/lib/types";
import { lookupWorkspaceShare, recordShareView } from "@/lib/workspaces/shares";
import { shareKeywordLabel } from "@/lib/workspaces/shares-core";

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

const STYLES = (
  <>
    <link rel="stylesheet" href="/assets/css/variables.css" />
    <link rel="stylesheet" href="/assets/css/base.css" />
    <link rel="stylesheet" href="/assets/css/component.css" />
    <link rel="stylesheet" href="/assets/css/layout.css" />
    <link rel="stylesheet" href="/assets/css/summary.css" />
  </>
);

function Unavailable({ message }: { message: string }) {
  return (
    <>
      {STYLES}
      <main className="notice-shell">
        <Link className="notice-brand" href="/">
          <BrandLogo />
        </Link>
        <section className="card notice-card">
          <span className="notice-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" />
              <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19" />
            </svg>
          </span>
          <span className="notice-eyebrow">Client share</span>
          <h1 className="notice-title">ลิงก์นี้ใช้งานไม่ได้</h1>
          <p className="notice-copy">{message}</p>
          <div className="notice-actions">
            <Link className="btn btn-ghost" href="/">
              กลับหน้าแรก
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}

export default async function WorkspaceSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const share = await lookupWorkspaceShare(token);
  if (share?.state !== "valid") {
    return (
      <Unavailable
        message={
          share?.state === "expired"
            ? "ลิงก์นี้หมดอายุแล้ว กรุณาขอลิงก์ใหม่จากเจ้าของ workspace"
            : "ลิงก์นี้ถูกยกเลิกหรือไม่ถูกต้อง"
        }
      />
    );
  }

  await recordShareView(share.id).catch(() => {});
  const data = await getSummary({
    workspaceId: share.workspaceId,
    keywords: share.keywords.length ? share.keywords : undefined,
  });
  const featured = [...data.items]
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 8);
  const ideas = featured.slice(0, 4);
  const latestAt = data.items.reduce<string | null>((latest, item) => {
    const value = item.created_at ?? null;
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);

  return (
    <>
      {STYLES}
      <main className="client-shell">
        <header className="client-header">
          <div className="client-brand">
            <span className="client-logo">TrendRail</span>
            <span className="client-for">สรุปสำหรับ {share.workspaceName}</span>
          </div>
          <ClientActions />
        </header>
        <p className="client-meta">
          {shareKeywordLabel(share.keywords)} · ทั้งหมด · อัปเดตล่าสุด {thaiDate(latestAt) || "—"} ·
          ลิงก์หมดอายุ {thaiDate(share.expiresAt)}
          {share.allowDownloads ? " · ดาวน์โหลด CSV ได้" : ""}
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

        {share.allowDownloads ? (
          <p className="client-empty">
            <a href={`/api/share/${token}/export`}>ดาวน์โหลด CSV</a>
          </p>
        ) : null}

        <footer className="client-footer">
          <span>ข้อมูลจากการเก็บแบบ manual · read-only share link</span>
          <a href="/privacy">ความเป็นส่วนตัวและคุกกี้</a>
        </footer>
      </main>
    </>
  );
}
