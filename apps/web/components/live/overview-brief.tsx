import Link from "next/link";
import { type Summary, sourceLabel } from "@/lib/data/live";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import type { Item } from "@/lib/types";
import { SourceIcon } from "./source-icon";

export function OverviewBrief({
  data,
  latest,
  sources,
  itemsHref,
  filters,
  scoped,
  collect,
  lang,
}: {
  data: Summary;
  latest?: Item;
  sources: [string, number][];
  itemsHref: string;
  filters: string;
  scoped: boolean;
  collect: boolean;
  lang: Lang;
}) {
  const t = (copy: string) => tr(lang, copy);
  const number = new Intl.NumberFormat(lang);
  const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 });
  const saved = Date.parse(latest?.created_at ?? "");
  return (
    <section className="overview-brief" aria-labelledby="brief-title">
      <div className="brief-toolbar">
        <span>{filters}</span>
        <a href="#overview-filters">{t("ตัวกรอง")}</a>
        {collect && (
          <a className="brief-collect" href="#overview-collect">
            {t("เก็บข้อมูล")} <span aria-hidden="true">↓</span>
          </a>
        )}
      </div>
      <div className="brief-surface">
        <div className="brief-story">
          {latest ? (
            <>
              <p className="brief-kicker">
                {t(data.sampled ? "บันทึกล่าสุดในชุดตัวอย่าง" : "รายการที่เก็บล่าสุด")}
              </p>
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
              <a
                className="brief-action"
                href={latest.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("เปิดต้นฉบับ")} <span aria-hidden="true">↗</span>
              </a>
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
        </div>
        {sources.length > 0 && (
          <section className="brief-sources" aria-labelledby="brief-sources-title">
            <h3 id="brief-sources-title">{t("จำนวนรายการตามแหล่งข่าว")}</h3>
            <ul>
              {sources.map(([source, count]) => (
                <li key={source}>
                  <span className="brief-source-label">
                    <SourceIcon source={source} size={15} />
                    {sourceLabel(source)}
                  </span>
                  <b>{number.format(count)}</b>
                  <span className="brief-track" aria-hidden="true">
                    <i style={{ width: `${(count / Math.max(1, sources[0][1])) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            {data.metrics.likes > 0 || data.metrics.plays > 0 ? (
              <small>
                {compact.format(data.metrics.plays)} {t("เพลย์")} ·{" "}
                {compact.format(data.metrics.likes)} {t("ไลก์")}
              </small>
            ) : null}
          </section>
        )}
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
          </div>
          <div>
            <dt>{t("คีย์เวิร์ด")}</dt>
            <dd>{number.format(data.keywords)}</dd>
          </div>
          <div>
            <dt>{t("แหล่งข่าว")}</dt>
            <dd>{number.format(sources.length)}</dd>
          </div>
          <div>
            <dt>{t("ยอดวิวรวม")}</dt>
            <dd>{compact.format(data.metrics.views)}</dd>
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
    </section>
  );
}
