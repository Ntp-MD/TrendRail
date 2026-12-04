"use client";

import { useState } from "react";
import type { Lang } from "@/lib/i18n";

export function ActivityExplorer({
  days,
  lang,
}: {
  days: { label: string; count: number }[];
  lang: Lang;
}) {
  const peak = Math.max(...days.map((day) => day.count));
  const [selection, setSelection] = useState<string | null>(null);
  const selected =
    days.find((day) => day.label === selection) ?? days.find((day) => day.count === peak);
  if (!selected) return null;
  const th = lang === "th";
  const number = new Intl.NumberFormat(lang);
  const unit = th ? "รายการ" : selected.count === 1 ? "item" : "items";
  return (
    <div className="activity-explorer">
      <div className="activity-readout">
        <select
          aria-label={th ? "เลือกวันที่เก็บข้อมูล" : "Select collection day"}
          value={selected.label}
          onChange={(event) => setSelection(event.target.value)}
        >
          {days.map((day) => (
            <option key={day.label} value={day.label}>
              {day.label}
            </option>
          ))}
        </select>
        <output aria-live="polite">
          {number.format(selected.count)} {unit}
          {selected.count === peak && <small>{th ? "สูงสุดในช่วงนี้" : "Period peak"}</small>}
        </output>
      </div>
      <ol
        className="activity-chart"
        aria-label={th ? "รายการที่เก็บในแต่ละวัน" : "Items collected each day"}
      >
        {days.map((day) => (
          <li key={day.label}>
            <button
              type="button"
              className="activity-pick"
              aria-pressed={selected.label === day.label}
              aria-label={`${day.label} · ${number.format(day.count)} ${th ? "รายการ" : "items"}`}
              onClick={() => setSelection(day.label)}
            >
              <span className="activity-column" aria-hidden="true">
                <i style={{ height: `${(day.count / (peak || 1)) * 100}%` }} />
              </span>
              <span className="activity-day" aria-hidden="true">
                {day.label}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
