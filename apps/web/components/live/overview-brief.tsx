import Link from "next/link";
import { type Summary, sourceLabel } from "@/lib/data/live";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import type { Item } from "@/lib/types";
import { appVariant } from "@/lib/variant";
import { SourceIcon } from "./source-icon";

export function OverviewBrief({
  data,
  sources,
  itemsHref,
  filters,
  collect,
  businessProfile,
  preview = false,
  lang,
}: {
  data: Summary;
  sources: [string, number][];
  itemsHref: string;
  filters: string;
  collect: boolean;
  businessProfile?: {
    business_name?: string;
    products?: string;
    competitors?: string | null;
  } | null;
  preview?: boolean;
  lang: Lang;
}) {
  const t = (copy: string) => tr(lang, copy);
  const number = new Intl.NumberFormat(lang);
  const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 });
  const askPlaceholder = businessProfile?.competitors?.trim()
    ? trTemplate(lang, "เช่น ข้อเสนอของ {competitors} ต่างจากเราอย่างไร?", {
        competitors: businessProfile.competitors.trim(),
      })
    : businessProfile?.products?.trim()
      ? trTemplate(lang, "เช่น คู่แข่งตั้งราคาหรือโปรสำหรับ {products} อย่างไร?", {
          products: businessProfile.products.trim(),
        })
      : t("เช่น คู่แข่งในย่านตั้งราคาโปรอย่างไร?");
  return (
    <div className="overview-brief">
      <div className="brief-toolbar">
        <span>{filters}</span>
        <Link href="/live/analysis">{t("วิเคราะห์")}</Link>
        <a href="#overview-filters">{t("ตัวกรอง")}</a>
        {collect && (
          <a className="brief-collect" href="#overview-collect">
            {t("เก็บข้อมูล")} <span aria-hidden="true">↓</span>
          </a>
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
      <div className="brief-ask">
        <span className="brief-ask-label">{t("เริ่มจากคำถามธุรกิจของคุณ")}</span>
        {preview ? (
          <Link className="btn btn-primary btn-sm" href="/live/analysis">
            {t("เปิดตัวอย่างการวิเคราะห์ →")}
          </Link>
        ) : (
          <form action="/live/analysis" method="get" className="brief-ask-form">
            <input
              type="text"
              name="question"
              maxLength={500}
              placeholder={askPlaceholder}
              aria-label={t("คำถามที่ต้องการวิเคราะห์")}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              {t("เริ่มวิเคราะห์ →")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function OverviewStory({ latest, sampled, scoped, collect, lang }: {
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
          <p className="brief-kicker">
            {t(sampled ? "บันทึกล่าสุดในชุดตัวอย่าง" : "รายการที่เก็บล่าสุด")}
          </p>
          <h2 id="brief-title">
            <a
              href={appVariant() === "mockup" ? undefined : latest.url}
              title={latest.title}
              target="_blank"
              rel="noopener noreferrer"
            >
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
          {appVariant() !== "mockup" && latest.url && (
            <a
              className="brief-action"
              href={latest.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("เปิดต้นฉบับ")} <span aria-hidden="true">↗</span>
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

export function OverviewSources({ data, sources, lang }: {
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
  );
}
