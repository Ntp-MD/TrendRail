import Link from "next/link";
import { type Summary, sourceLabel } from "@/lib/data/live";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import type { Item } from "@/lib/types";
import { SourceIcon } from "./source-icon";

export function OverviewBrief({
  data,
  sources,
  itemsHref,
  termsHref,
  sourcesHref,
  topReachHref,
  keyword,
  period,
  collect,
  lang,
}: {
  data: Summary;
  sources: [string, number][];
  itemsHref: string;
  termsHref: string;
  sourcesHref: string;
  topReachHref: string;
  keyword: string;
  period: string;
  collect: boolean;
  lang: Lang;
}) {
  const t = (copy: string) => tr(lang, copy);
  const number = new Intl.NumberFormat(lang);
  const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 });
  const topSource = sources[0]?.[0] ? sourceLabel(sources[0][0]) : null;
  return (
    <div className="overview-brief">
      <div className="brief-toolbar">
        <div className="brief-scope">
          <strong>{keyword}</strong>
          <span>{period}</span>
        </div>
        <div className="action-row">
          <button className="btn btn-ghost btn-sm" type="button" popoverTarget="raily">
            {lang === "th" ? "ถาม Raily" : "Ask Raily"}
          </button>
          <a className="btn btn-ghost btn-sm" href="#overview-filters">
            {t("ตัวกรอง")}
          </a>
          {collect && (
            <a className="btn btn-primary btn-sm" href="#overview-collect">
              {t("เก็บข้อมูล")}
            </a>
          )}
        </div>
      </div>
      {data.total > 0 && (
        <dl className="brief-metrics">
          <div>
            <dt>{t("รายการทั้งหมด")}</dt>
            <dd>
              <Link
                href={itemsHref}
                aria-label={`${t("รายการทั้งหมด")} · ${number.format(data.total)}`}
              >
                {number.format(data.total)}
              </Link>
            </dd>
            <dd className="brief-metric-link">
              <Link href={itemsHref}>{t("เปิดรายการ →")}</Link>
            </dd>
          </div>
          <div>
            <dt>{t("คีย์เวิร์ด")}</dt>
            <dd>
              <Link
                href={termsHref}
                aria-label={`${t("คีย์เวิร์ด")} · ${number.format(data.keywords)}`}
              >
                {number.format(data.keywords)}
              </Link>
            </dd>
            <dd className="brief-metric-link">
              <Link href={termsHref}>{t("ดูอันดับคำ →")}</Link>
            </dd>
          </div>
          <div>
            <dt>{t("แหล่งข่าว")}</dt>
            <dd>
              <Link
                href={sourcesHref}
                aria-label={`${t("แหล่งข่าว")} · ${number.format(sources.length)}`}
              >
                {number.format(sources.length)}
              </Link>
            </dd>
            <dd className="brief-metric-link">
              {topSource ? (
                `${t("สูงสุด")}: ${topSource}`
              ) : (
                <Link href={sourcesHref}>{t("ดูแหล่งข่าว →")}</Link>
              )}
            </dd>
          </div>
          <div>
            <dt>{t("ยอดวิวรวม")}</dt>
            <dd>
              <Link
                href={topReachHref}
                aria-label={`${t("ยอดวิวรวม")} · ${compact.format(data.metrics.views)}`}
              >
                {compact.format(data.metrics.views)}
              </Link>
            </dd>
            <dd className="brief-metric-link">
              <Link href={topReachHref}>{t("รายการ Reach สูงสุด →")}</Link>
            </dd>
          </div>
        </dl>
      )}
      {data.sampled && (
        <p className="brief-sample">
          {trTemplate(lang, "สถิติแหล่งข่าว คีย์เวิร์ด และยอดวิวคำนวณจากตัวอย่าง {count} รายการ", {
            count: number.format(data.sampleSize),
          })}
        </p>
      )}
    </div>
  );
}

export function OverviewStory({
  latest,
  sampled,
  scoped,
  collect,
  lang,
}: {
  latest?: Item;
  sampled: boolean;
  scoped: boolean;
  collect: boolean;
  lang: Lang;
}) {
  const t = (copy: string) => tr(lang, copy);
  const saved = Date.parse(latest?.created_at ?? "");
  return (
    <article className="brief-story">
      {latest ? (
        <>
          <p className="brief-kicker">{t(sampled ? "บันทึกล่าสุดในชุดตัวอย่าง" : "รายการที่เก็บล่าสุด")}</p>
          <h2 id="brief-title">
            <a href={latest.url} title={latest.title} target="_blank" rel="noopener noreferrer">
              {latest.title}
            </a>
          </h2>
          <p className="brief-byline">
            <strong>{sourceLabel(latest.source)}</strong>
            {Number.isFinite(saved) && (
              <time dateTime={latest.created_at}>
                {new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
                  dateStyle: "medium",
                  timeZone: "Asia/Bangkok",
                }).format(saved)}
              </time>
            )}
          </p>
          {latest.url && (
            <a className="brief-action" href={latest.url} target="_blank" rel="noopener noreferrer">
              {t("เปิดต้นฉบับ")}
            </a>
          )}
        </>
      ) : (
        <>
          <h2 id="brief-title">{t(scoped ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ยังไม่มีรายการที่เก็บไว้")}</h2>
          {scoped ? (
            <Link className="brief-action" href="/live">
              {t("ล้างตัวกรอง")}
            </Link>
          ) : (
            collect && (
              <a className="brief-action" href="#overview-collect">
                {t("เริ่มเก็บข้อมูล")}
              </a>
            )
          )}
        </>
      )}
    </article>
  );
}

export function OverviewSources({
  data,
  sources,
  lang,
}: {
  data: Summary;
  sources: [string, number][];
  lang: Lang;
}) {
  if (!sources.length) return null;
  const t = (copy: string) => tr(lang, copy);
  const number = new Intl.NumberFormat(lang);
  const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 });
  return (
    <section className="brief-sources" aria-labelledby="brief-sources-title">
      <h2 id="brief-sources-title">{t("จำนวนรายการตามแหล่งข่าว")}</h2>
      <ul>
        {sources.map(([source, count]) => (
          <li key={source}>
            <span className="brief-source-label">
              <SourceIcon source={source} size={15} />
              {sourceLabel(source)}
            </span>
            <span className="brief-track" aria-hidden="true">
              <i style={{ width: `${(count / Math.max(1, sources[0][1])) * 100}%` }} />
            </span>
            <b>{number.format(count)}</b>
          </li>
        ))}
      </ul>
      {data.metrics.likes > 0 || data.metrics.plays > 0 ? (
        <small>
          {compact.format(data.metrics.plays)} {t("เพลย์")} · {compact.format(data.metrics.likes)}{" "}
          {t("ไลก์")}
        </small>
      ) : null}
    </section>
  );
}
