import { Fragment, type ReactNode } from "react";
import { scoreBand, sourceLabel } from "@/lib/data/live";
import { type Lang, tr } from "@/lib/i18n";
import type { Item } from "@/lib/types";
import { SelectAll } from "./select-all";
import { SourceIcon } from "./source-icon";

export function formatScore(item: Item): string {
  const score = Number(item.score) || 0;
  if (!score) return "—";
  const unit = item.metric && item.metric !== "none" ? ` ${item.metric}` : "";
  return score.toLocaleString("en-US") + unit;
}

export function ItemRows({
  items,
  withSignal = true,
  actions,
  badge,
  selectable = false,
  lang = "en",
}: {
  items: Item[];
  withSignal?: boolean;
  actions?: (item: Item) => ReactNode;
  /** Optional per-row marker rendered before the title (e.g. a NEW badge). */
  badge?: (item: Item) => ReactNode;
  selectable?: boolean;
  lang?: Lang;
}) {
  const columns = 4 + (selectable ? 1 : 0) + (withSignal ? 1 : 0) + (actions ? 1 : 0);
  return (
    <table>
      <caption className="visually-hidden">{tr(lang, "รายการ")}</caption>
      <thead>
        <tr>
          {selectable && (
            <th scope="col" className="sel-cell">
              <SelectAll />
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
          {withSignal && (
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
                        aria-label={`Select ${item.title}`}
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
                    <a
                      className="row-title"
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {item.title}
                    </a>
                  </div>
                  <div className="row-channel-wrap">
                    {item.author && <span className="row-channel">{item.author}</span>}
                    {/* Reach is hidden as its own column on phones; repeat it under the title. */}
                    <span className="row-metric-inline">{formatScore(item)}</span>
                  </div>
                </td>
                <td className="col-metric">
                  <b>{formatScore(item)}</b>
                </td>
                {withSignal && (
                  <td className="col-signal">
                    <span className={`pill ${band.cls}`}>{tr(lang, band.label)}</span>
                  </td>
                )}
                <td className="col-link">
                  <a
                    className="row-open"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ whiteSpace: "nowrap" }}
                  >
                    {tr(lang, "เปิด →")}
                  </a>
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
