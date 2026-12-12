import Link from "next/link";
import { after } from "next/server";

import { BrandLogo } from "@/components/brand-logo";
import { AnswerMarkdown } from "@/components/chat/answer-markdown";
import { ClientActions } from "@/components/summary/client-actions";
import { Badge } from "@/components/ui/badge";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { type Lang, tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import type { Item } from "@/lib/types";
import { lookupWorkspaceShare, recordShareView } from "@/lib/workspaces/shares";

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

function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function Unavailable({ lang, expired }: { lang: Lang; expired: boolean }) {
  return (
    <main className="notice-shell route-share-unavailable" lang={lang}>
      <Link className="notice-brand" href="/">
        <BrandLogo />
      </Link>
      <section className="notice-document" aria-labelledby="share-unavailable-title">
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
          <h1 className="notice-title" id="share-unavailable-title">
            {tr(lang, "ลิงก์นี้ใช้งานไม่ได้")}
          </h1>
        </header>
        <p className="notice-copy">
          {tr(
            lang,
            expired ? "ลิงก์นี้หมดอายุแล้ว กรุณาขอลิงก์ใหม่จากเจ้าของ workspace" : "ลิงก์นี้ถูกยกเลิกหรือไม่ถูกต้อง",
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

  after(() => recordShareView(share.id).catch(() => {}));

  if (share.answer) {
    const { question, reply, sources, createdAt } = share.answer;
    return (
      <main className="client-shell share-document" lang={lang}>
        <header className="client-header tr-fade-rise">
          <div className="client-brand">
            <BrandLogo />
            <Badge variant="outline">
              {lang === "th" ? "รายงานสรุปจาก Raily · อ่านอย่างเดียว" : "Raily Brief · Read-only"}
            </Badge>
            <h1 className="client-for">
              {tr(lang, "สรุปสำหรับ")} {share.workspaceName}
            </h1>
          </div>
          <ClientActions />
        </header>

        <dl className="share-scope">
          <div>
            <dt>{lang === "th" ? "สร้างรายงานเมื่อ" : "Created"}</dt>
            <dd className="tabular-nums">{thaiDate(createdAt, lang) || "—"}</dd>
          </div>
          <div>
            <dt>{lang === "th" ? "แหล่งอ้างอิงที่ยืนยันแล้ว" : "Verified sources"}</dt>
            <dd className="tabular-nums">
              {lang === "th"
                ? `${sources.length.toLocaleString("en-US")} แหล่ง`
                : `${sources.length.toLocaleString("en-US")} sources`}
            </dd>
          </div>
          <div>
            <dt>{tr(lang, "ลิงก์หมดอายุ")}</dt>
            <dd className="tabular-nums">{thaiDate(share.expiresAt, lang)}</dd>
          </div>
        </dl>

        <div className="client-report">
          <section className="share-reading tr-fade-rise" aria-labelledby="share-answer-question">
            <div className="client-card-head">
              <h2 id="share-answer-question" className="min-w-0 [overflow-wrap:anywhere]">
                {question}
              </h2>
            </div>
            <AnswerMarkdown text={reply} />
          </section>

          {sources.length > 0 ? (
            <section className="share-reading tr-fade-rise" aria-labelledby="share-sources-title">
              <div className="client-card-head">
                <h2 id="share-sources-title">
                  {lang === "th" ? "แหล่งอ้างอิงที่ตรวจสอบแล้ว" : "Verified sources"}
                </h2>
                <span className="tabular-nums">{sources.length.toLocaleString("en-US")}</span>
              </div>
              <ol className="client-list tr-stagger-list">
                {sources.map((source) => (
                  <li key={source.url}>
                    {isHttpUrl(source.url) ? (
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        {source.title}
                      </a>
                    ) : (
                      <span>{source.title}</span>
                    )}
                    {source.sourceDomain ? (
                      <span className="share-item-meta">
                        <span>{source.sourceDomain}</span>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section
            className="share-reading share-consensus"
            aria-label={tr(lang, "สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว")}
          >
            <div className="share-consensus-actions">
              <Badge variant="secondary">{tr(lang, "สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว")}</Badge>
            </div>
            <p className="share-consensus-copy">
              {lang === "th"
                ? "บทวิเคราะห์นี้สร้างจากแหล่งข่าวที่ตรวจสอบได้และแชร์จาก workspace ของเจ้าของลิงก์"
                : "This brief was generated from verified sources and shared from the link owner's workspace."}
            </p>
            <div className="share-consensus-actions">
              <Link className="btn btn-primary" href="/chat?from=share">
                {tr(lang, "ลองถาม Raily ฟรี ไม่ต้องสมัคร")}
              </Link>
            </div>
          </section>

          <footer className="client-footer">
            <span>
              {lang === "th"
                ? "รายงานสรุปจากแหล่งที่ตรวจสอบได้ · ลิงก์สำหรับอ่านอย่างเดียว"
                : "Verified source report · read-only share link"}
            </span>
            <a href="/privacy">{tr(lang, "ความเป็นส่วนตัวและคุกกี้")}</a>
          </footer>
        </div>
      </main>
    );
  }

  const data = await getSummary({
    workspaceId: share.workspaceId,
    keywords: share.keywords.length ? share.keywords : undefined,
  });
  const featured = [...data.items]
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .slice(0, 8);
  const ideas = featured.slice(0, 4);
  const sourceCount = Object.keys(data.bySource).length;
  const latestAt = data.items.reduce<string | null>((latest, item) => {
    const value = item.created_at ?? null;
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);

  return (
    <main className="client-shell share-document" lang={lang}>
      <header className="client-header tr-fade-rise">
        <div className="client-brand">
          <BrandLogo />
          <Badge variant="outline">
            {lang === "th" ? "รายงานสรุปผู้บริหาร · อ่านอย่างเดียว" : "Executive Brief · Read-only"}
          </Badge>
          <h1 className="client-for">
            {tr(lang, "สรุปสำหรับ")} {share.workspaceName}
          </h1>
        </div>
        <ClientActions />
      </header>
      <dl className="share-scope">
        <div>
          <dt>{tr(lang, "คีย์เวิร์ด")}</dt>
          <dd>
            {share.keywords.length ? (
              <ul>
                {share.keywords.map((keyword) => (
                  <li key={keyword}>{keyword}</li>
                ))}
              </ul>
            ) : (
              tr(lang, "ทุกคีย์เวิร์ด")
            )}
          </dd>
        </div>
        <div>
          <dt>{lang === "th" ? "ช่วงเวลา" : "Period"}</dt>
          <dd>{tr(lang, "ทั้งหมด")}</dd>
        </div>
        <div>
          <dt>{tr(lang, "อัปเดตล่าสุด")}</dt>
          <dd>{thaiDate(latestAt, lang) || "—"}</dd>
        </div>
        <div>
          <dt>{tr(lang, "ลิงก์หมดอายุ")}</dt>
          <dd>{thaiDate(share.expiresAt, lang)}</dd>
        </div>
        {share.allowDownloads ? (
          <div>
            <dt>{tr(lang, "ดาวน์โหลด CSV ได้")}</dt>
            <dd>
              <a href={`/api/share/${token}/export`}>{tr(lang, "ดาวน์โหลด CSV")}</a>
            </dd>
          </div>
        ) : null}
      </dl>

      <dl className="client-stats tr-stagger-list">
        {[
          { value: data.total, label: tr(lang, "รายการที่เก็บไว้"), lead: true },
          { value: data.keywords, label: tr(lang, "คีย์เวิร์ด") },
          { value: sourceCount, label: tr(lang, "แหล่งข่าว") },
          { value: data.metrics.views, label: tr(lang, "ยอดวิวรวม") },
        ].map(({ value, label, lead }) => (
          <div
            className={
              lead ? "client-stat share-stat-lead tr-surface-lift" : "client-stat tr-surface-lift"
            }
            key={label}
          >
            <dt>{label}</dt>
            <dd className="tabular-nums">{value.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>

      <div className="client-report">
        <section className="share-reading tr-fade-rise" aria-labelledby="share-highlights-title">
          <div className="client-card-head">
            <h2 id="share-highlights-title">{tr(lang, "ไฮไลต์ที่ควรรู้")}</h2>
            <span className="tabular-nums">
              {featured.length} / {data.total.toLocaleString("en-US")}
            </span>
          </div>
          {featured.length ? (
            <ol className="client-list tr-stagger-list">
              {featured.map((item) => (
                <li key={item.id ?? item.url}>
                  {isHttpUrl(item.url) ? (
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                  ) : (
                    <span>{item.title}</span>
                  )}
                  <span className="share-item-meta">
                    <span>{sourceLabel(item.source)}</span>
                    {item.author ? <span>{item.author}</span> : null}
                    <span>{reach(item)}</span>
                    {item.published ? <span>{thaiDate(item.published, lang)}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="client-empty">{tr(lang, "ยังไม่มีรายการในช่วงนี้")}</p>
          )}
        </section>

        <div className="client-columns">
          <section className="share-reading" aria-labelledby="share-terms-title">
            <div className="client-card-head">
              <h2 id="share-terms-title">{tr(lang, "คำที่พูดถึง")}</h2>
            </div>
            {data.topTerms.length ? (
              <dl className="client-terms">
                {data.topTerms.map(([word, count]) => (
                  <div className="client-term" key={word}>
                    <dt>{word}</dt>
                    <dd>{count.toLocaleString("en-US")}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="client-empty">{tr(lang, "ยังไม่มีคำที่พบบ่อย")}</p>
            )}
          </section>
          <section className="share-reading" aria-labelledby="share-ideas-title">
            <div className="client-card-head">
              <h2 id="share-ideas-title">{tr(lang, "ไอเดียที่ต่อยอดได้")}</h2>
            </div>
            <ul className="client-list client-list-compact">
              {ideas.length ? (
                ideas.map((item, index) => (
                  <li key={item.id ?? item.url}>
                    {isHttpUrl(item.url) ? (
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        {item.title}
                      </a>
                    ) : (
                      <span>{item.title}</span>
                    )}
                    <span className="share-item-meta">
                      <span>{tr(lang, FORMATS[index % FORMATS.length])}</span>
                      <span>{sourceLabel(item.source)}</span>
                    </span>
                  </li>
                ))
              ) : (
                <li className="client-empty">{tr(lang, "ยังไม่มีไอเดียในช่วงนี้")}</li>
              )}
            </ul>
          </section>
        </div>

        <section
          className="share-reading share-consensus"
          aria-label={tr(lang, "สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว")}
        >
          <div className="share-consensus-actions">
            <Badge variant="secondary">{tr(lang, "สัญญาณตลาดสาธารณะที่ตรวจสอบแล้ว")}</Badge>
          </div>
          <p className="share-consensus-copy">
            {tr(
              lang,
              "หน้านี้สรุปจาก workspace ของเจ้าของลิงก์ ส่วนสัญญาณตลาดสาธารณะที่ตรวจสอบแล้วมาจากหลายแหล่งภายนอก",
            )}
          </p>
          <div className="share-consensus-actions">
            <Link className="btn btn-primary" href="/chat?from=share">
              {tr(lang, "ลองถาม Raily ฟรี ไม่ต้องสมัคร")}
            </Link>
          </div>
        </section>

        <footer className="client-footer">
          <span>{tr(lang, "ข้อมูลจากการเก็บแบบ manual · read-only share link")}</span>
          <a href="/privacy">{tr(lang, "ความเป็นส่วนตัวและคุกกี้")}</a>
        </footer>
      </div>
    </main>
  );
}
