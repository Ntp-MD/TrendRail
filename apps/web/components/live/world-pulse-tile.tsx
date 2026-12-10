"use client";

import { ArrowUpRight, Flame, Globe2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorldPulseItem, WorldPulseSnapshot } from "@/lib/data/overview-pulse-core";
import type { Lang } from "@/lib/i18n";

/** Bangkok date + time; empty when the timestamp is missing or unparseable. */
function formatBangkokDateTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(new Date(ms));
}

export function BentoWorldPulse({
  pulse,
  lang,
  onAskRaily,
}: {
  pulse: WorldPulseSnapshot;
  lang: Lang;
  onAskRaily: (prompt: string) => void;
}) {
  const th = lang === "th";
  const defaultTab = pulse.trends.length > 0 ? "trends" : "wiki";
  const [tab, setTab] = useState<"trends" | "wiki">(defaultTab);

  const items: WorldPulseItem[] = tab === "trends" ? pulse.trends : pulse.wiki;
  // Health for the selected source only: a failure or empty result in one
  // feed must never be reported as the other feed's state.
  const sourceName = tab === "trends" ? "Google Trends TH" : "Wikipedia TH";
  const health = pulse.sourceHealth?.[tab === "trends" ? "google_trends" : "wikipedia"];
  const checkedLabel = formatBangkokDateTime(health?.checkedAt, lang);
  const publishedLabel = formatBangkokDateTime(health?.lastKnownPublishedAt, lang);
  const publishedText = publishedLabel
    ? th
      ? `เผยแพร่ล่าสุดที่ทราบ ${publishedLabel} น.`
      : `Last known publication ${publishedLabel} BKK`
    : "";

  // Raw collector errors never reach the UI; only the outcome is described.
  const failedWithItems = health?.state === "failed" && items.length > 0;
  const failedWithoutItems = health?.state === "failed" && items.length === 0;
  const successfulEmpty = !!health && health.state !== "failed" && items.length === 0;
  let statusNote = "";
  if (!health) {
    statusNote = th
      ? `ขณะนี้ยังไม่ทราบสถานะของ ${sourceName}`
      : `Status for ${sourceName} is currently unavailable.`;
  } else if (failedWithItems) {
    statusNote = th
      ? `${sourceName} ตรวจไม่สำเร็จในรอบล่าสุด — แสดงรายการบางส่วนที่ได้กลับมา`
      : `${sourceName} failed its latest check — showing the partial items it returned.`;
  } else if (failedWithoutItems) {
    statusNote = th
      ? `${sourceName} ตรวจไม่สำเร็จในรอบล่าสุด และรอบนี้ไม่ได้รับรายการกลับมา`
      : `${sourceName} failed its latest check and returned no items this time.`;
  } else if (successfulEmpty) {
    statusNote = th
      ? `${sourceName} ตรวจสำเร็จแล้ว แต่รอบล่าสุดไม่มีรายการกลับมา`
      : `${sourceName} was checked successfully but returned no items this time.`;
  }

  return (
    <section
      className="bento-tile bento-span-12 bento-tile-world"
      aria-labelledby="bento-world-pulse-title"
    >
      <div className="bento-tile-head">
        <div className="bento-world-head-copy">
          <div className="bento-world-title-row">
            <Globe2 className="size-4 text-[var(--bento-cobalt)] shrink-0" aria-hidden="true" />
            <h3 id="bento-world-pulse-title" className="bento-tile-title">
              {th ? "ชีพจรตลาดไทยวันนี้" : "Thailand live pulse"}
            </h3>
            {checkedLabel ? (
              <Badge variant="secondary" className="bento-world-time tabular-nums">
                {th ? `ตรวจล่าสุด ${checkedLabel} น.` : `Last checked ${checkedLabel} BKK`}
              </Badge>
            ) : null}
          </div>
          <p className="bento-tile-sub">
            {th
              ? "กระแสค้นหาและหัวข้อที่คนไทยสนใจสูงสุดวันนี้จากฟีดสาธารณะ — อัปเดตตลอดแม้คีย์เวิร์ดร้านยังเงียบ"
              : "Live public search and readership surges across Thailand — refreshed continuously even on quiet workspace days."}
          </p>
        </div>

        <div className="bento-world-controls">
          <Tabs value={tab} onValueChange={(next) => setTab(next === "wiki" ? "wiki" : "trends")}>
            <TabsList className="bento-pill-tabs">
              <TabsTrigger value="trends" className="bento-pill-tab">
                <span>Google Trends TH</span>
                {pulse.trends.length > 0 ? (
                  <span className="bento-world-tab-count tabular-nums">{pulse.trends.length}</span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="wiki" className="bento-pill-tab">
                <span>Wikipedia TH</span>
                {pulse.wiki.length > 0 ? (
                  <span className="bento-world-tab-count tabular-nums">{pulse.wiki.length}</span>
                ) : null}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {items.length > 0 && (statusNote || publishedText) ? (
        <p className="bento-world-meta">
          <span className="bento-world-metric">
            {[statusNote, publishedText].filter(Boolean).join(" · ")}
          </span>
        </p>
      ) : null}

      {items.length > 0 ? (
        <ol className="bento-world-grid">
          {items.map((item, idx) => (
            <li key={item.id} className="bento-world-card">
              <span className="bento-world-rank tabular-nums">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <div className="bento-world-card-body">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bento-world-link"
                >
                  <span className="bento-world-topic">{item.title}</span>
                  <ArrowUpRight className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                </a>
                <div className="bento-world-meta">
                  <span className="bento-world-metric tabular-nums">
                    <Flame className="size-3 shrink-0" aria-hidden="true" />
                    {item.badge}
                  </span>
                  <button
                    type="button"
                    className="bento-world-ask-btn"
                    onClick={() =>
                      onAskRaily(
                        th
                          ? `กระแส "${item.title}" กำลังมาแรงในไทยวันนี้ เชื่อมโยงหรือต่อยอดคอนเทนต์ให้ธุรกิจเราได้อย่างไร?`
                          : `"${item.title}" is trending in Thailand today — how can our business connect or turn it into a content angle?`,
                      )
                    }
                  >
                    <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                    <span>{th ? "ถาม Raily" : "Ask Raily"}</span>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="bento-empty">
          <p>{[statusNote, publishedText].filter(Boolean).join(" ")}</p>
          <Link href="/live/sources" className="bento-tile-link">
            {th ? "ดูสถานะแหล่งข่าว" : "Check sources"}
          </Link>
        </div>
      )}
    </section>
  );
}
