import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { ClientActions } from "@/components/summary/client-actions";
import { getSummary, sourceLabel } from "@/lib/data/live";
import type { Item } from "@/lib/types";
import { type Lang, tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { lookupWorkspaceShare, recordShareView } from "@/lib/workspaces/shares";
import { shareKeywordLabel } from "@/lib/workspaces/shares-core";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const lang = await getLang();
  return {
    title: `TrendRail — ${tr(lang, "สรุปสำหรับลูกค้า")}`,
    robots: { index: false, follow: false },
  };
}

const FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"];

function reach(item: Item): string {
  const score = Number(item.score) || 0;
  if (!score) return "—";
  const unit = item.metric && item.metric !== "none" ? ` ${item.metric}` : "";
  return score.toLocaleString("en-US") + unit;
}

function thaiDate(value: string | null | undefined, lang: Lang): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(lang === "th" ? "th-TH" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function Unavailable({ lang, expired }: { lang: Lang; expired: boolean }) {
  return (
    <main className="notice-shell">
        <Link className="notice-brand" href="/">
          <BrandLogo />
        </Link>
        <section className="card notice-card">
          <header className="notice-heading">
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
            <h1 className="notice-title">{tr(lang, "ลิงก์นี้ใช้งานไม่ได้")}</h1>
          </header>
          <p className="notice-copy">
            {tr(
              lang,
              expired
                ? "ลิงก์นี้หมดอายุแล้ว กรุณาขอลิงก์ใหม่จากเจ้าของ workspace"
                : "ลิงก์นี้ถูกยกเลิกหรือไม่ถูกต้อง",
            )}
          </p>
          <div className="notice-actions">
            <Link className="btn btn-ghost" href="/">
              {tr(lang, "กลับหน้าแรก")}
            </Link>
          </div>
        </section>
      </main>
  );
}

export default async function WorkspaceSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [share, lang] = await Promise.all([lookupWorkspaceShare(token), getLang()]);
  if (share?.state !== "valid") {
    return <Unavailable lang={lang} expired={share?.state === "expired"} />;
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
  const sourceCount = Object.keys(data.bySource).length;
  const statMax = Math.max(1, data.total, data.keywords, sourceCount, data.metrics.views);
  const latestAt = data.items.reduce<string | null>((latest, item) => {
    const value = item.created_at ?? null;
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);

  return (
    <main className="client-shell">
        <header className="client-header">
          <div className="client-brand">
            <span className="client-logo">TrendRail</span>
            <span className="client-for">
              {tr(lang, "สรุปสำหรับ")} {share.workspaceName}
            </span>
          </div>
          <ClientActions />
        </header>
        <p className="client-meta">
          {shareKeywordLabel(share.keywords)} · {tr(lang, "ทั้งหมด")} ·{" "}
          {tr(lang, "อัปเดตล่าสุด")} {thaiDate(latestAt, lang) || "—"} ·{" "}
          {tr(lang, "ลิงก์หมดอายุ")} {thaiDate(share.expiresAt, lang)}
          {share.allowDownloads ? ` · ${tr(lang, "ดาวน์โหลด CSV ได้")}` : ""}
        </p>

        <section className="client-stats">
          {[
            { value: data.total, label: tr(lang, "รายการที่เก็บไว้") },
            { value: data.keywords, label: tr(lang, "คีย์เวิร์ด") },
            { value: sourceCount, label: tr(lang, "แหล่งข่าว") },
            { value: data.metrics.views, label: tr(lang, "ยอดวิวรวม") },
          ].map(({ value, label }) => (
            <div className="client-stat" key={label}>
              <b>{value.toLocaleString("en-US")}</b>
              <span>{label}</span>
              <span className="client-track" aria-hidden="true">
                <i style={{ width: `${Math.round((value / statMax) * 100)}%` }} />
              </span>
            </div>
          ))}
        </section>

        <div className="client-report">
          <section className="client-card">
            <div className="client-card-head">
              <h2>{tr(lang, "ไฮไลต์ที่ควรรู้")}</h2>
              <span>
                {featured.length} / {data.total.toLocaleString("en-US")}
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
                      {item.published ? ` · ${thaiDate(item.published, lang)}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="client-empty">{tr(lang, "ยังไม่มีรายการในช่วงนี้")}</p>
            )}
          </section>

          <div className="client-columns">
            <section className="client-card">
              <div className="client-card-head">
                <h2>{tr(lang, "คำที่พูดถึง")}</h2>
              </div>
              <div className="client-terms">
                {data.topTerms.length ? (
                  data.topTerms.map(([word, count]) => (
                    <span className="client-term" key={word}>
                      {word} <b>{count}</b>
                    </span>
                  ))
                ) : (
                  <p className="client-empty">{tr(lang, "ยังไม่มีคำที่พบบ่อย")}</p>
                )}
              </div>
            </section>
            <section className="client-card">
              <div className="client-card-head">
                <h2>{tr(lang, "ไอเดียที่ต่อยอดได้")}</h2>
              </div>
              <ul className="client-list client-list-compact">
                {ideas.length ? (
                  ideas.map((item, index) => (
                    <li key={item.id ?? item.url}>
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        {item.title}
                      </a>
                      <span>
                        {tr(lang, FORMATS[index % FORMATS.length])} · {sourceLabel(item.source)}
                      </span>
                    </li>
                  ))
                ) : (
                  <li className="client-empty">{tr(lang, "ยังไม่มีไอเดียในช่วงนี้")}</li>
                )}
              </ul>
            </section>
          </div>

          {share.allowDownloads ? (
            <p className="client-empty">
              <a href={`/api/share/${token}/export`}>{tr(lang, "ดาวน์โหลด CSV")}</a>
            </p>
          ) : null}

          <footer className="client-footer">
            <span>{tr(lang, "ข้อมูลจากการเก็บแบบ manual · read-only share link")}</span>
            <a href="/privacy">{tr(lang, "ความเป็นส่วนตัวและคุกกี้")}</a>
          </footer>
        </div>
      </main>
  );
}
