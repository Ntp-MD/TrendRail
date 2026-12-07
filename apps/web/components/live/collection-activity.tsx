"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Summary } from "@/lib/data/live";
import { type Lang, tr } from "@/lib/i18n";

import { ActivityExplorer } from "./activity-explorer";

const DAY = 86_400_000;
const BANGKOK_OFFSET = 7 * 3_600_000;
const DAYS_SHOWN = 12;

export type BentoDayBucket = {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
};

export function BentoCollectionActivity({
  days,
  selectedDay,
  onSelectDay,
  lang,
}: {
  days: BentoDayBucket[];
  selectedDay: string | null;
  onSelectDay: (dayKey: string | null) => void;
  lang: Lang;
}) {
  const th = lang === "th";
  const [period, setPeriod] = useState<"7" | "12" | "14">("12");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const visibleDays = useMemo(() => {
    const count = Number(period);
    return days.slice(-count);
  }, [days, period]);

  const maxCount = useMemo(
    () => Math.max(0, ...visibleDays.map((day) => day.count)),
    [visibleDays],
  );
  const peakDayKey = useMemo(() => {
    if (maxCount <= 0) return null;
    for (let i = visibleDays.length - 1; i >= 0; i -= 1) {
      if (visibleDays[i].count === maxCount) return visibleDays[i].key;
    }
    return null;
  }, [visibleDays, maxCount]);

  const total = useMemo(
    () => visibleDays.reduce((sum, day) => sum + day.count, 0),
    [visibleDays],
  );

  const number = new Intl.NumberFormat(lang);

  return (
    <section
      className="bento-tile bento-span-5 bento-row-2 bento-tile-d"
      aria-labelledby="bento-activity-title"
    >
      <div className="bento-tile-head">
        <div>
          <h3 id="bento-activity-title" className="bento-tile-title">
            {tr(lang, "กิจกรรมการเก็บข้อมูล")}
          </h3>
          <p className="text-xs text-[var(--bento-muted)]">
            {th
              ? `${number.format(total)} รายการในช่วง ${period} วัน`
              : `${number.format(total)} items in last ${period} days`}
          </p>
        </div>
        <Select
          value={period}
          onValueChange={(next) => {
            if (next === "7" || next === "12" || next === "14") setPeriod(next);
          }}
        >
          <SelectTrigger
            size="sm"
            className="rounded-full border-[var(--bento-subtle-strong)] bg-[var(--bento-subtle)] text-xs text-[var(--bento-ink)]"
            aria-label={th ? "ช่วงวันกิจกรรม" : "Activity window"}
          >
            <SelectValue>
              {th ? `${period} วัน` : `${period} days`}
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="7">{th ? "7 วัน" : "7 days"}</SelectItem>
            <SelectItem value="12">{th ? "12 วัน" : "12 days"}</SelectItem>
            <SelectItem value="14">{th ? "14 วัน" : "14 days"}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {visibleDays.length > 0 && maxCount > 0 ? (
        <div
          className="bento-capsule-chart"
          role="group"
          aria-label={tr(lang, "กิจกรรมการเก็บข้อมูล")}
        >
          {visibleDays.map((day) => {
            const isPeak = day.key === peakDayKey;
            const isEmpty = day.count === 0;
            const isSelected = selectedDay === day.key;
            const showPill =
              !isEmpty &&
              (hoveredKey === day.key ||
                isSelected ||
                (!hoveredKey && !selectedDay && isPeak));
            const heightPct = isEmpty
              ? 36
              : Math.max(24, Math.round((day.count / Math.max(1, maxCount)) * 100));

            return (
              <div className="bento-capsule-col" key={day.key}>
                <div className="bento-capsule-track">
                  {isEmpty ? (
                    <span
                      className="bento-capsule-bar bento-hatch is-empty"
                      title={`${day.label}: 0`}
                      aria-hidden="true"
                    />
                  ) : (
                    <button
                      type="button"
                      className={`bento-capsule-bar${isPeak ? " is-peak" : " is-normal"}${isSelected ? " is-selected" : ""}`}
                      style={{ height: `${heightPct}%` }}
                      aria-pressed={isSelected}
                      aria-label={`${day.label}: ${number.format(day.count)}`}
                      onMouseEnter={() => setHoveredKey(day.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onFocus={() => setHoveredKey(day.key)}
                      onBlur={() => setHoveredKey(null)}
                      onClick={() => onSelectDay(isSelected ? null : day.key)}
                    >
                      {showPill ? (
                        <span className="bento-value-pill">
                          {number.format(day.count)}
                        </span>
                      ) : null}
                    </button>
                  )}
                </div>
                <span className="bento-capsule-day">{day.shortLabel}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bento-empty">
          <p>
            {th
              ? "ยังไม่มีข้อมูลรายวันที่เก็บในช่วงนี้"
              : "No dated collection activity in this window yet."}
          </p>
        </div>
      )}
    </section>
  );
}

/** Legacy export kept for compatibility with non-Overview callers if any. */
export function CollectionActivity({
  data,
  lang,
  itemsHref,
}: {
  data: Summary;
  lang: Lang;
  itemsHref: string;
}) {
  const th = lang === "th";
  const counts = new Map<number, number>();
  let lastDay = -Infinity;
  for (const item of data.items) {
    const timestamp = Date.parse(item.created_at ?? "");
    if (!Number.isFinite(timestamp)) continue;
    const day = Math.floor((timestamp + BANGKOK_OFFSET) / DAY);
    counts.set(day, (counts.get(day) ?? 0) + 1);
    lastDay = Math.max(lastDay, day);
  }
  const date = new Intl.DateTimeFormat(th ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const days = counts.size
    ? Array.from({ length: DAYS_SHOWN }, (_, index) => {
        const day = lastDay - DAYS_SHOWN + 1 + index;
        return { label: date.format(day * DAY), count: counts.get(day) ?? 0 };
      })
    : [];
  const peak = Math.max(0, ...days.map((day) => day.count));
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const active = days.filter((day) => day.count > 0).length;
  const number = new Intl.NumberFormat(lang);
  return (
    <section className="collection-activity" aria-labelledby="collection-activity-title">
      <header className="activity-heading">
        <h2 id="collection-activity-title">{th ? "กิจกรรมการเก็บข้อมูล" : "Collection activity"}</h2>
        <Link className="btn btn-ghost btn-sm" href={itemsHref}>
          {th ? "เปิดรายการ" : "Open items"}
        </Link>
      </header>
      {days.length ? (
        <>
          <div className="activity-period">
            <span>
              {days[0].label} - {days[days.length - 1].label}
            </span>
            {data.sampled && (
              <span>
                {th ? "จากตัวอย่าง" : "Sample of"} {number.format(data.sampleSize)}
              </span>
            )}
          </div>
          <dl className="activity-stats">
            {[
              [th ? "รายการที่เก็บ" : "Items collected", total],
              [th ? "สูงสุดต่อวัน" : "Peak in one day", peak],
              [th ? "วันที่มีข้อมูล" : "Active days", active],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{number.format(Number(value))}</dd>
              </div>
            ))}
          </dl>
          <ActivityExplorer days={days} lang={lang} />
        </>
      ) : (
        <p className="activity-period">
          {th ? "ยังไม่มีรายการที่ระบุวันที่เก็บในขอบเขตนี้" : "No dated items in this selection."}
        </p>
      )}
    </section>
  );
}
