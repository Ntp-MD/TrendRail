"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Flame, Globe2, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorldPulseItem, WorldPulseSnapshot } from "@/lib/data/overview-pulse-core";
import type { Lang } from "@/lib/i18n";

function formatBangkokClock(iso: string, lang: Lang): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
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
  const clockLabel = formatBangkokClock(pulse.fetchedAt, lang);
  const totalLive = pulse.trends.length + pulse.wiki.length;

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
            {clockLabel ? (
              <Badge variant="secondary" className="bento-world-time tabular-nums">
                {th ? `ดึงสด ${clockLabel} น.` : `Live ${clockLabel} BKK`}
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
          <Tabs
            value={tab}
            onValueChange={(next) => setTab(next === "wiki" ? "wiki" : "trends")}
          >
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
          <p>
            {totalLive === 0
              ? th
                ? "เชื่อมต่อฟีด Google Trends / Wikipedia ไม่สำเร็จชั่วคราว ลองเปิดดูสถานะแหล่งข่าวหรือรีเฟรชอีกครั้ง"
                : "Public Google Trends and Wikipedia feeds are temporarily unreachable. Check source health or retry shortly."
              : th
                ? "ยังไม่มีรายการในแท็บนี้ ลองสลับดูอีกแหล่งด้านบน"
                : "No items in this feed right now. Switch to the other tab above."}
          </p>
          <Link href="/live/sources" className="bento-tile-link">
            {th ? "ดูสถานะแหล่งข่าว" : "Check sources"}
          </Link>
        </div>
      )}
    </section>
  );
}
