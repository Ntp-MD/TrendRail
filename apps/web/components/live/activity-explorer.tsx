"use client";

import { useEffect, useRef, useState } from "react";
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
  const chartRef = useRef<HTMLOListElement>(null);
  const [fade, setFade] = useState<"none" | "start" | "end" | "both">("none");
  useEffect(() => {
    const chart = chartRef.current;
    if (!selected || !chart) return;
    const activeDay = chart.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!activeDay) return;
    const dayRect = activeDay.getBoundingClientRect();
    const chartRect = chart.getBoundingClientRect();
    chart.scrollLeft += dayRect.left + dayRect.width / 2 - (chartRect.left + chartRect.width / 2);
  }, [selected]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const updateFade = () => {
      const overflow = chart.scrollWidth - chart.clientWidth;
      const start = chart.scrollLeft > 2;
      const end = chart.scrollLeft < overflow - 2;
      setFade(start && end ? "both" : start ? "start" : end ? "end" : "none");
    };
    updateFade();
    const observer = new ResizeObserver(updateFade);
    observer.observe(chart);
    chart.addEventListener("scroll", updateFade, { passive: true });
    return () => {
      observer.disconnect();
      chart.removeEventListener("scroll", updateFade);
    };
  }, []);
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
        ref={chartRef}
        className="activity-chart scroll-fade-x"
        data-fade={fade}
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
