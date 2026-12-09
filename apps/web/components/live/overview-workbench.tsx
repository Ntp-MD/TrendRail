"use client";

import { ExternalLink, MessageSquare, MoreHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { BentoSignalSvg } from "@/components/live/charts";
import { SourceIcon } from "@/components/live/source-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sourceLabel } from "@/lib/data/sources";
import { formatDate } from "@/lib/format-date";
import type { Lang } from "@/lib/i18n";
import { decodeHtmlText } from "@/lib/lead/contracts";

export type BentoTrendPoint = {
  label: string;
  marketSignals: number;
  competitorSignals: number;
};

export function BentoSignalTile({
  trend,
  canCollect,
  lang,
}: {
  trend: BentoTrendPoint[];
  canCollect: boolean;
  lang: Lang;
}) {
  const th = lang === "th";
  const [series, setSeries] = useState<"market" | "competitor">("market");
  const points = useMemo(
    () =>
      trend.map((pt) => ({
        label: pt.label,
        value: series === "competitor" ? pt.competitorSignals : pt.marketSignals,
      })),
    [trend, series],
  );
  const nonZeroCount = useMemo(() => points.filter((pt) => pt.value > 0).length, [points]);
  const defaultIdx = useMemo(() => {
    let best = Math.max(0, points.length - 1);
    let bestVal = -1;
    points.forEach((pt, index) => {
      if (pt.value >= bestVal) {
        bestVal = pt.value;
        best = index;
      }
    });
    return best;
  }, [points]);
  const [activeIndex, setActiveIndex] = useState<number>(defaultIdx);
  const clampedIndex = Math.min(Math.max(0, activeIndex), Math.max(0, points.length - 1));

  function openCollectSheet() {
    const trigger = document.getElementById("bento-collect-trigger");
    trigger?.click();
  }

  return (
    <section
      className="bento-tile bento-span-4 bento-row-2 bento-tile-e"
      aria-labelledby="bento-signal-title"
    >
      <div className="bento-tile-head">
        <h3 id="bento-signal-title" className="bento-tile-title">
          {th ? "สัญญาณตลาดและคู่แข่ง" : "Market & competitor"}
        </h3>
        <Tabs
          value={series}
          onValueChange={(next) => {
            if (next === "market" || next === "competitor") {
              setSeries(next);
            }
          }}
        >
          <TabsList
            className="bento-pill-tabs h-auto overflow-y-hidden p-1"
            aria-label={th ? "เลือกชุดสัญญาณ" : "Signal series"}
          >
            <TabsTrigger value="market" className="bento-pill-tab">
              {th ? "ตลาด" : "Market"}
            </TabsTrigger>
            <TabsTrigger value="competitor" className="bento-pill-tab">
              {th ? "คู่แข่ง" : "Competitor"}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {nonZeroCount >= 3 ? (
        <div className="flex flex-col gap-2">
          <BentoSignalSvg
            points={points}
            activeIndex={clampedIndex}
            onSelectIndex={setActiveIndex}
            variant={series}
            ariaLabel={th ? "กราฟสัญญาณตลาดและคู่แข่ง" : "Market and competitor signal chart"}
          />
          <div className="sr-only">
            {points.map((pt, idx) => (
              <button key={pt.label} type="button" onClick={() => setActiveIndex(idx)}>
                {`${pt.label}: ${pt.value}`}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="bento-empty">
          <p>
            {th
              ? series === "competitor"
                ? "ยังพบสัญญาณคู่แข่งไม่ครบ 3 วันในรอบนี้"
                : "ยังพบสัญญาณตลาดไม่ครบ 3 วันในรอบนี้"
              : series === "competitor"
                ? "Fewer than 3 active competitor days in this scan."
                : "Fewer than 3 active market days in this scan."}
          </p>
          {canCollect ? (
            <Button
              type="button"
              variant="default"
              size="sm"
              className="bento-btn-pill bento-btn-primary rounded-full bg-[var(--bento-inverted-bg)] text-[var(--bento-inverted-fg)] hover:opacity-90"
              onClick={openCollectSheet}
            >
              {th ? "เก็บข้อมูล" : "Collect data"}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

export type BentoCalendarDay = {
  key: string;
  dayNumber: number;
  count: number;
  isToday: boolean;
};

export function BentoCalendarTile({
  monthLabel,
  leadingBlanks,
  days,
  selectedDay,
  onSelectDay,
  lang,
}: {
  monthLabel: string;
  leadingBlanks: number;
  days: BentoCalendarDay[];
  selectedDay: string | null;
  onSelectDay: (dayKey: string | null) => void;
  lang: Lang;
}) {
  const th = lang === "th";
  const activeCount = useMemo(() => days.filter((day) => day.count > 0).length, [days]);
  const weekdays = th
    ? [
        { key: "mon", label: "จ" },
        { key: "tue", label: "อ" },
        { key: "wed", label: "พ" },
        { key: "thu", label: "พฤ" },
        { key: "fri", label: "ศ" },
        { key: "sat", label: "ส" },
        { key: "sun", label: "อา" },
      ]
    : [
        { key: "mon", label: "M" },
        { key: "tue", label: "T" },
        { key: "wed", label: "W" },
        { key: "thu", label: "T" },
        { key: "fri", label: "F" },
        { key: "sat", label: "S" },
        { key: "sun", label: "S" },
      ];
  const blankSlots = Array.from(
    { length: leadingBlanks },
    (_, slot) => `${monthLabel}-blank-${slot}`,
  );

  return (
    <section
      className="bento-tile bento-span-3 bento-row-2 bento-tile-f"
      aria-labelledby="bento-calendar-title"
    >
      <div className="bento-tile-head">
        <div>
          <h3 id="bento-calendar-title" className="bento-tile-title">
            {monthLabel}
          </h3>
          <p className="text-xs text-[var(--bento-muted)]">
            {th
              ? `มีข้อมูล ${activeCount} วัน`
              : activeCount === 1
                ? "1 active day"
                : `${activeCount} active days`}
          </p>
        </div>
        {selectedDay ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="rounded-full text-xs"
            onClick={() => onSelectDay(null)}
          >
            <X className="size-3" aria-hidden="true" />
            <span>{th ? "ล้าง" : "Clear"}</span>
          </Button>
        ) : null}
      </div>

      <div className="bento-calendar-grid">
        {weekdays.map((weekday) => (
          <span key={weekday.key} className="bento-cal-dow">
            {weekday.label}
          </span>
        ))}
        {blankSlots.map((slot) => (
          <span key={slot} className="bento-cal-day is-blank" aria-hidden="true" />
        ))}
        {days.map((day) => {
          const hasData = day.count > 0;
          const isSelected = selectedDay === day.key;
          if (!hasData) {
            return (
              <span
                key={day.key}
                className={`bento-cal-day${day.isToday ? " is-today" : ""}`}
                title={`${day.key}: 0`}
              >
                {day.dayNumber}
              </span>
            );
          }
          return (
            <button
              key={day.key}
              type="button"
              className={`bento-cal-day has-data${day.isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
              aria-pressed={isSelected}
              aria-label={th ? `${day.key}: ${day.count} รายการ` : `${day.key}: ${day.count} items`}
              title={th ? `${day.key}: ${day.count} รายการ` : `${day.key}: ${day.count} items`}
              onClick={() => onSelectDay(isSelected ? null : day.key)}
            >
              {day.dayNumber}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export type BentoNewsRow = {
  id: string;
  title: string;
  url: string;
  source: string;
  dateIso: string;
  dayKey: string;
  category: "market" | "competitor";
  reach: number;
};

export function BentoNewsTableTile({
  rows,
  totalItems,
  itemsHref,
  selectedDay,
  onClearDay,
  onAskRaily,
  lang,
}: {
  rows: BentoNewsRow[];
  totalItems: number;
  itemsHref: string;
  selectedDay: string | null;
  onClearDay: () => void;
  onAskRaily: (prompt: string) => void;
  lang: Lang;
}) {
  const th = lang === "th";
  const [sourceTab, setSourceTab] = useState<string>("all");
  const compact = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  const sourceOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      counts.set(row.source, (counts.get(row.source) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([src]) => src);
  }, [rows]);

  const filtered = useMemo(() => {
    return rows
      .filter((row) => (sourceTab === "all" ? true : row.source === sourceTab))
      .filter((row) => (selectedDay ? row.dayKey === selectedDay : true))
      .slice(0, 5);
  }, [rows, sourceTab, selectedDay]);

  return (
    <section
      className="bento-tile bento-span-8 bento-tile-g"
      id="overview-featured"
      aria-labelledby="bento-news-title"
    >
      <div className="bento-tile-head flex-wrap">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="bento-news-title" className="bento-tile-title">
            {th ? "ข่าวและรายการล่าสุด" : "News & items"}
          </h3>
          {selectedDay ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="rounded-full"
              onClick={onClearDay}
            >
              <span>{selectedDay}</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={sourceTab}
            onValueChange={(next) => {
              if (typeof next === "string") setSourceTab(next);
            }}
          >
            <TabsList
              className="bento-pill-tabs h-auto overflow-y-hidden p-1"
              aria-label={th ? "กรองตามแหล่งข่าว" : "Filter by source"}
            >
              <TabsTrigger value="all" className="bento-pill-tab">
                {th ? "ทั้งหมด" : "All"}
              </TabsTrigger>
              {sourceOptions.map((src) => (
                <TabsTrigger key={src} value={src} className="bento-pill-tab">
                  {sourceLabel(src)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <Link href={itemsHref} className="bento-tile-link">
            {th ? `ดูทั้งหมด (${totalItems})` : `View all (${totalItems})`}
          </Link>
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="w-full overflow-hidden">
          <Table className="bento-news-table w-full table-fixed">
            <TableBody>
              {filtered.map((row) => {
                const decoded = decodeHtmlText(row.title);
                const askPrompt = th
                  ? `ช่วยสรุปผลกระทบจากข่าว "${decoded}" ต่อธุรกิจของเราหน่อย`
                  : `How does "${decoded}" affect our business?`;
                return (
                  <TableRow key={row.id} className="bento-news-row border-0">
                    <TableCell className="bento-news-cell w-12">
                      <span className="bento-news-avatar">
                        <SourceIcon source={row.source} size={18} />
                      </span>
                    </TableCell>
                    <TableCell className="bento-news-cell whitespace-normal min-w-0">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bento-news-link"
                        title={decoded}
                      >
                        {decoded}
                      </a>
                      <span className="block truncate text-xs text-[var(--bento-muted)]">
                        {sourceLabel(row.source)}
                        {row.dateIso ? ` · ${formatDate(row.dateIso, lang)}` : ""}
                      </span>
                    </TableCell>
                    <TableCell className="bento-news-cell hidden w-24 whitespace-nowrap sm:table-cell">
                      <Badge
                        variant="secondary"
                        className="rounded-full bg-[var(--bento-subtle)] text-[var(--bento-ink)]"
                      >
                        <span
                          className={`bento-dot ${
                            row.category === "competitor" ? "bento-dot-orange" : "bento-dot-cobalt"
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          {row.category === "competitor"
                            ? th
                              ? "คู่แข่ง"
                              : "Competitor"
                            : th
                              ? "ตลาด"
                              : "Market"}
                        </span>
                      </Badge>
                    </TableCell>
                    <TableCell className="bento-news-cell hidden w-16 text-right font-semibold tabular-nums whitespace-nowrap sm:table-cell">
                      {row.reach > 0 ? compact.format(row.reach) : "-"}
                    </TableCell>
                    <TableCell className="bento-news-cell w-10 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="max-lg:size-11 rounded-full text-[var(--bento-muted)] hover:bg-[var(--bento-subtle)] hover:text-[var(--bento-ink)]"
                              aria-label={th ? "ตัวเลือกรายการ" : "Item actions"}
                            />
                          }
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              window.open(row.url, "_blank", "noopener,noreferrer");
                            }}
                          >
                            <ExternalLink className="size-4" aria-hidden="true" />
                            <span>{th ? "เปิดข่าว" : "Open news"}</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => onAskRaily(askPrompt)}>
                            <MessageSquare className="size-4" aria-hidden="true" />
                            <span>{th ? "ถาม Raily" : "Ask Raily"}</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="bento-empty">
          <p>
            {selectedDay
              ? sourceTab === "all"
                ? th
                  ? `ไม่มีรายการที่ตรงกับมุมมองนี้สำหรับวันที่ ${selectedDay}`
                  : `No items match this view for ${selectedDay}.`
                : th
                  ? `ไม่มีรายการจาก ${sourceLabel(sourceTab)} ที่ตรงกับมุมมองนี้สำหรับวันที่ ${selectedDay}`
                  : `No items from ${sourceLabel(sourceTab)} match this view for ${selectedDay}.`
              : th
                ? "ยังไม่มีข่าวหรือรายการในขอบเขตนี้"
                : "No news or items in this selection yet."}
          </p>
          {selectedDay ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bento-btn-pill bento-btn-outline"
              onClick={onClearDay}
            >
              {th ? "แสดงทุกวัน" : "Show all days"}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
