"use client";

import type { LucideIcon } from "lucide-react";
import { Megaphone, Newspaper, Play, XIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { type Lang, trTemplate } from "@/lib/i18n";

import { SourceIcon } from "./source-icon";

export type RelatedMediaGroupKey = "videos" | "news" | "ads";

export type RelatedMediaMetric = {
  kind: "views" | "plays" | "likes";
  value: number;
};

export type RelatedMediaItem = {
  url: string;
  title: string;
  publisher: string;
  publishedAt: string;
  metric: RelatedMediaMetric | null;
  thumbnail: string | null;
  source: string;
};

export type RelatedMediaGroup = {
  key: RelatedMediaGroupKey;
  items: RelatedMediaItem[];
};

export type RelatedMediaTerm = {
  word: string;
  href: string;
  share: number;
  heightPct: number;
  isTop: boolean;
  momentumText: string | null;
  momentumTone: string;
  groups: RelatedMediaGroup[];
};

const GROUP_COPY: Record<RelatedMediaGroupKey, { th: string; en: string }> = {
  videos: { th: "วิดีโอ", en: "Videos" },
  news: { th: "ข่าว", en: "News" },
  ads: { th: "โฆษณา", en: "Ads" },
};

const GROUP_ICONS: Record<RelatedMediaGroupKey, LucideIcon> = {
  videos: Play,
  news: Newspaper,
  ads: Megaphone,
};

const MOBILE_QUERY = "(max-width: 639px)";

function useMobileSheet(): boolean {
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return mobile;
}

function formatSavedDate(iso: string, lang: Lang): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(ms);
}

function RelatedMediaThumb({
  item,
  group,
}: {
  item: RelatedMediaItem;
  group: RelatedMediaGroupKey;
}) {
  const [failed, setFailed] = useState(false);
  const Icon = GROUP_ICONS[group];
  return (
    <span className="flex aspect-video w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
      {item.thumbnail && !failed ? (
        // biome-ignore lint/performance/noImgElement: external YouTube thumbnails are not covered by next.config image domains
        <img
          src={item.thumbnail}
          alt=""
          width={128}
          height={72}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}

function RelatedMediaRow({
  item,
  group,
  lang,
}: {
  item: RelatedMediaItem;
  group: RelatedMediaGroupKey;
  lang: Lang;
}) {
  const th = lang === "th";
  const compact = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const saved = formatSavedDate(item.publishedAt, lang);
  const metricKind =
    item.metric?.kind === "plays"
      ? th
        ? "ครั้งที่เล่น"
        : "plays"
      : item.metric?.kind === "likes"
        ? th
          ? "ถูกใจ"
          : "likes"
        : th
          ? "ครั้งที่ดู"
          : "views";
  const metric = item.metric ? `${compact.format(item.metric.value)} ${metricKind}` : null;

  return (
    <li className="min-w-0">
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-w-0 gap-3 rounded-xl border border-border p-3 transition-colors hover:bg-muted/50"
      >
        <RelatedMediaThumb item={item} group={group} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 [overflow-wrap:anywhere] font-medium text-foreground">
            {item.title}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <SourceIcon source={item.source} size={14} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{item.publisher}</span>
            </span>
            {saved ? (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={item.publishedAt}>{saved}</time>
              </>
            ) : null}
            {metric ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{metric}</span>
              </>
            ) : null}
          </span>
        </span>
      </a>
    </li>
  );
}

function RelatedMediaPanel({
  term,
  lang,
  mobile,
  sampled,
  sampleSize,
  platformFiltered,
}: {
  term: RelatedMediaTerm;
  lang: Lang;
  mobile: boolean;
  sampled: boolean;
  sampleSize: number;
  platformFiltered: boolean;
}) {
  const th = lang === "th";
  const [open, setOpen] = useState(false);
  const number = new Intl.NumberFormat(lang);

  const scopeCopy = platformFiltered
    ? th
      ? "จากแพลตฟอร์มที่เลือกในช่วงนี้"
      : "From the selected platform in this scope."
    : th
      ? "จากรายการที่บันทึกไว้ในช่วงนี้"
      : "From saved records in this scope.";
  const sampleCopy = sampled
    ? th
      ? `อิงจากตัวอย่าง ${number.format(sampleSize)} รายการที่โหลดแล้ว`
      : `Based on the loaded sample of ${number.format(sampleSize)} items.`
    : "";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <button
            type="button"
            className={`bento-kw-col min-h-11 min-w-11 p-0 leading-[inherit] text-start${term.isTop ? " is-top" : ""}`}
            aria-label={th ? `เปิดสื่อที่เกี่ยวข้องกับ ${term.word}` : `Open related media for ${term.word}`}
          />
        }
      >
        <span
          className="bento-kw-bar motion-reduce:transition-none"
          style={{ height: `${term.heightPct}%` }}
        >
          {term.isTop ? (
            <span className="bento-kw-top-pill" title={term.word}>
              {term.word}
            </span>
          ) : null}
          <span className="bento-kw-pct">{term.share}%</span>
        </span>
        <span className="bento-kw-name" title={term.word}>
          {term.word}
        </span>
        {term.momentumText ? (
          <span className={`bento-kw-delta tabular-nums ${term.momentumTone}`}>
            {term.momentumText}
          </span>
        ) : null}
      </SheetTrigger>

      <SheetContent
        side={mobile ? "bottom" : "right"}
        showCloseButton={false}
        className="overview-sheet-content max-sm:max-h-[85dvh] max-sm:w-full max-sm:max-w-full max-sm:rounded-t-2xl motion-reduce:transition-none"
      >
        <SheetHeader className="flex-row items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <SheetTitle className="[overflow-wrap:anywhere]">
              {th ? `สื่อที่เกี่ยวข้องกับ ${term.word}` : `Media related to ${term.word}`}
            </SheetTitle>
            <SheetDescription>
              {scopeCopy}
              {sampleCopy ? ` ${sampleCopy}` : ""}
            </SheetDescription>
          </div>
          <SheetClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-11 shrink-0 rounded-full lg:size-8"
              />
            }
          >
            <XIcon className="size-4" aria-hidden="true" />
            <span className="sr-only">{th ? "ปิด" : "Close"}</span>
          </SheetClose>
        </SheetHeader>

        <div className="overview-sheet-body min-h-0 overscroll-contain">
          {term.groups.length > 0 ? (
            term.groups.map((group) => (
              <section key={group.key} className="flex min-w-0 flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {th ? GROUP_COPY[group.key].th : GROUP_COPY[group.key].en}
                </h3>
                <ul className="flex min-w-0 flex-col gap-2">
                  {group.items.map((item) => (
                    <RelatedMediaRow
                      key={`${group.key}:${item.url}`}
                      item={item}
                      group={group.key}
                      lang={lang}
                    />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <div className="bento-empty">
              <p>
                {platformFiltered
                  ? th
                    ? "ไม่พบสื่อที่บันทึกไว้ซึ่งตรงกับคำนี้และตัวกรองแพลตฟอร์ม"
                    : "No saved related media matches this keyword and platform filter."
                  : th
                    ? "ยังไม่มีสื่อที่เกี่ยวข้องซึ่งบันทึกไว้สำหรับคำนี้"
                    : "No saved related media for this keyword yet."}
              </p>
            </div>
          )}
        </div>

        <div className="border-t border-border p-5">
          <Link
            href={term.href}
            prefetch={false}
            className="inline-flex min-h-11 min-w-11 items-center gap-1.5 [overflow-wrap:anywhere] text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {trTemplate(lang, "ดูรายการที่มีคำว่า {word}", { word: term.word })}
          </Link>
        </div>
        <div aria-hidden="true" className="h-[env(safe-area-inset-bottom)] shrink-0 sm:hidden" />
      </SheetContent>
    </Sheet>
  );
}

export function RelatedMediaBars({
  terms,
  lang,
  sampled,
  sampleSize,
  platformFiltered,
}: {
  terms: RelatedMediaTerm[];
  lang: Lang;
  sampled: boolean;
  sampleSize: number;
  platformFiltered: boolean;
}) {
  const mobile = useMobileSheet();

  return (
    <div className="bento-kw-bars">
      {terms.map((term) => (
        <RelatedMediaPanel
          key={term.word}
          term={term}
          lang={lang}
          mobile={mobile}
          sampled={sampled}
          sampleSize={sampleSize}
          platformFiltered={platformFiltered}
        />
      ))}
    </div>
  );
}
