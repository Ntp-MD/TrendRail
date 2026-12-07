import { Fragment, type ReactNode } from "react";
import { scoreBand, sourceLabel } from "@/lib/data/live";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import type { Item } from "@/lib/types";
import { SelectAll } from "./select-all";
import { SourceIcon } from "./source-icon";

export function formatScore(item: Item): string {
  const score = Number(item.score) || 0;
  if (!score) return "—";
  const unit = item.metric && item.metric !== "none" ? ` ${item.metric}` : "";
  return score.toLocaleString("en-US") + unit;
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

export function ItemRows({
  items,
  withSignal = true,
  actions,
  badge,
  selectable = false,
  showDetails = false,
  lang = "en",
  lifecycleDate,
}: {
  items: Item[];
  withSignal?: boolean;
  actions?: (item: Item) => ReactNode;
  /** Optional per-row marker rendered before the title (e.g. a NEW badge). */
  badge?: (item: Item) => ReactNode;
  selectable?: boolean;
  showDetails?: boolean;
  lang?: Lang;
  lifecycleDate?: "archived_at" | "deleted_at";
}) {
  const bands = items.map((item) => scoreBand(Number(item.score) || 0));
  // Signal is an exception marker: the steady band is the default and stays unlabelled.
  // Hide the whole column when no row is exceptional so the title gets the width back.
  const showSignal = withSignal && bands.some((band) => band.cls !== "steady");
  const columns = 4 + (selectable ? 1 : 0) + (showSignal ? 1 : 0) + (actions ? 1 : 0);
  const dates = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  });
  const lifecycleLabel =
    lifecycleDate === "deleted_at"
      ? lang === "th"
        ? "ลบเมื่อ"
        : "Deleted"
      : lang === "th"
        ? "เก็บเข้าคลังเมื่อ"
        : "Archived";
  function itemDate(value: string) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? (
      <time dateTime={value}>{dates.format(timestamp)}</time>
    ) : (
      tr(lang, "ไม่ระบุ")
    );
  }
  return (
    <table>
      <caption className="visually-hidden">{tr(lang, "รายการ")}</caption>
      <thead>
        <tr>
          {selectable && (
            <th scope="col" className="sel-cell">
              <SelectAll label={tr(lang, "เลือกทุกรายการในหน้านี้")} />
            </th>
          )}
          <th scope="col" className="col-source">
            {tr(lang, "แหล่งข่าว")}
          </th>
          <th scope="col" className="col-title">
            {tr(lang, "หัวข้อ")}
          </th>
          <th scope="col" className="col-metric">
            Reach
          </th>
          {showSignal && (
            <th scope="col" className="col-signal">
              {tr(lang, "ระดับ")}
            </th>
          )}
          <th scope="col" className="col-link">
            {tr(lang, "ลิงก์")}
          </th>
          {actions && (
            <th scope="col" className="col-actions">
              {tr(lang, "จัดการ")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => {
          const band = scoreBand(Number(item.score) || 0);
          const safeUrl = isHttpUrl(item.url);
          const key = `${item.id ?? `${item.keyword}-${item.canonical_url || item.url}`}-${index}`;
          return (
            <Fragment key={key}>
              <tr>
                {selectable && (
                  <td className="sel-cell">
                    <label className="check-hit">
                      <input
                        type="checkbox"
                        name="ids"
                        value={item.id}
                        aria-label={trTemplate(lang, "เลือก {title}", { title: item.title })}
                      />
                    </label>
                  </td>
                )}
                <td className="col-source">
                  <span className="src-cell">
                    <SourceIcon source={item.source} />
                    <span className="src-name">{sourceLabel(item.source)}</span>
                  </span>
                </td>
                <td className="col-title" title={item.title}>
                  <div className="row-title-line">
                    {badge?.(item)}
                    {safeUrl ? (
                      <a
                        className="row-title"
                        id={showDetails && item.id ? `item-${item.id}` : undefined}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {item.title}
                      </a>
                    ) : (
                      <span
                        className="row-title"
                        id={showDetails && item.id ? `item-${item.id}` : undefined}
                      >
                        {item.title}
                      </span>
                    )}
                  </div>
                  <div className="row-channel-wrap">
                    {item.author && <span className="row-channel">{item.author}</span>}
                    {/* Reach is hidden as its own column on phones; repeat it under the title. */}
                    <span className="row-metric-inline">{formatScore(item)}</span>
                    {showSignal && band.cls !== "steady" && (
                      <span className={`row-signal-inline pill ${band.cls}`}>
                        {tr(lang, band.label)}
                      </span>
                    )}
                  </div>
                  {lifecycleDate && item[lifecycleDate] && (
                    <p className="row-lifecycle">
                      <span>{lifecycleLabel}</span>
                      {itemDate(item[lifecycleDate])}
                    </p>
                  )}
                  {showDetails && (
                    <details className="item-details">
                      <summary>
                        {tr(lang, "รายละเอียด")}
                        <span className="visually-hidden"> · {item.title}</span>
                      </summary>
                      <dl>
                        <dt>{tr(lang, "แหล่งข่าว")}</dt>
                        <dd>{sourceLabel(item.source)}</dd>
                        <dt>{tr(lang, "คีย์เวิร์ด")}</dt>
                        <dd>{item.keyword || tr(lang, "ไม่ระบุ")}</dd>
                        <dt>{tr(lang, "เผยแพร่เมื่อ")}</dt>
                        <dd>{itemDate(item.published)}</dd>
                        <dt>{tr(lang, "บันทึกเมื่อ")}</dt>
                        <dd>{itemDate(item.created_at)}</dd>
                      </dl>
                    </details>
                  )}
                </td>
                <td className="col-metric">
                  <b>{formatScore(item)}</b>
                </td>
                {showSignal && (
                  <td className="col-signal">
                    <span className={`pill ${band.cls}`}>{tr(lang, band.label)}</span>
                  </td>
                )}
                <td className="col-link">
                  {safeUrl ? (
                    <a
                      className="row-open inline-nowrap"
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {lang === "th" ? "เปิดต้นฉบับ" : "Open original"}
                    </a>
                  ) : (
                    <span className="row-open inline-nowrap">—</span>
                  )}
                </td>
                {actions && <td className="col-actions">{actions(item)}</td>}
              </tr>
              {actions ? (
                <tr className="row-actions-row">
                  <td colSpan={columns}>{actions(item)}</td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
