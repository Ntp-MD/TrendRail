import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { type Summary, sourceLabel } from "@/lib/data/live";
import type { TermMomentum } from "@/lib/data/overview-pulse-core";
import { termCounts } from "@/lib/data/top-terms";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import { decodeHtmlText, isSafeQuickLinkUrl } from "@/lib/lead/contracts";
import type { Item } from "@/lib/types";

import {
  RelatedMediaBars,
  type RelatedMediaGroup,
  type RelatedMediaGroupKey,
  type RelatedMediaItem,
  type RelatedMediaTerm,
} from "./overview-related-media";
import { SourceIcon } from "./source-icon";

const STOPWORDS = new Set([
  "เปิด",
  "โลก",
  "กับ",
  "และ",
  "ที่",
  "ใน",
  "ของ",
  "ได้",
  "มี",
  "เป็น",
  "จาก",
  "ให้",
  "หรือ",
  "แต่",
  "ไม่",
  "ว่า",
  "นี้",
  "นั้น",
  "ซึ่ง",
  "เพื่อ",
  "โดย",
  "ไป",
  "มา",
  "แล้ว",
  "อยู่",
  "จะ",
  "ขึ้น",
  "ลง",
  "การ",
  "ความ",
  "คน",
  "ปี",
  "วัน",
  "เดือน",
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "more",
  "new",
  "how",
  "why",
  "what",
  "when",
  "who",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "your",
  "about",
  "into",
  "after",
  "over",
  "out",
  "not",
  "but",
  "all",
  "can",
  "its",
  "our",
  "their",
]);

function isMeaningfulKeyword(word: string): boolean {
  const cleaned = word.trim().toLowerCase();
  if (cleaned.length < 2) return false;
  if (/^\d+$/.test(cleaned)) return false;
  if (STOPWORDS.has(cleaned)) return false;
  return true;
}

const RELATED_MEDIA_GROUPS: RelatedMediaGroupKey[] = ["videos", "news", "ads"];

const RELATED_MEDIA_SOURCE_GROUP = new Map<string, RelatedMediaGroupKey>([
  ["youtube", "videos"],
  ["gnews", "news"],
  ["fbads", "ads"],
  ["ttads", "ads"],
]);

/** Overview `platform` links name an indexed source; only the Google News aliases are interchangeable. */
const RELATED_MEDIA_PLATFORM_SOURCES = new Map<string, string[]>([
  ["youtube", ["youtube"]],
  ["gnews", ["gnews"]],
  ["google_news", ["gnews"]],
  ["fbads", ["fbads"]],
  ["ttads", ["ttads"]],
]);

function safeMediaUrl(raw: string | undefined | null): string | null {
  if (!raw || !isSafeQuickLinkUrl(raw)) return null;
  return raw.trim();
}

function mediaUrlKey(url: string): string {
  const videoId = extractYoutubeId(url);
  if (videoId) return `youtube:${videoId}`;
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString();
}

function youtubeThumbnail(item: Item, source: string): string | null {
  if (source !== "youtube") return null;
  const id = extractYoutubeId(item.url);
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

function mediaMetric(item: Item): RelatedMediaItem["metric"] {
  const value = item.views;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  if (item.metric === "views") return { kind: "views", value: Math.round(value) };
  if (item.metric === "plays") return { kind: "plays", value: Math.round(value) };
  if (item.metric === "likes") return { kind: "likes", value: Math.round(value) };
  return null;
}

function buildRelatedMedia(
  terms: string[],
  items: Item[],
  platform: string | undefined,
): Record<string, RelatedMediaGroup[]> {
  const platformKey = (platform ?? "").trim().toLowerCase();
  const platformSources =
    !platformKey || platformKey === "all"
      ? null
      : (RELATED_MEDIA_PLATFORM_SOURCES.get(platformKey) ?? []);
  if (!terms.length || !items.length || (platformSources && platformSources.length === 0))
    return {};

  type Candidate = {
    group: RelatedMediaGroupKey;
    source: string;
    url: string;
    urlKey: string;
    item: Item;
    publishedAt: string;
    sortMs: number;
    tokens: Set<string>;
  };

  const candidates: Candidate[] = [];
  for (const item of items) {
    const rawSource = String(item.source ?? "").toLowerCase();
    const source = rawSource === "google_news" ? "gnews" : rawSource;
    const group = RELATED_MEDIA_SOURCE_GROUP.get(source);
    if (!group) continue;
    if (platformSources && !platformSources.includes(source)) continue;
    const url = safeMediaUrl(item.url);
    if (!url) continue;
    const publishedMs = Date.parse(item.published);
    const createdMs = Date.parse(item.created_at);
    const sortMs = Number.isFinite(publishedMs) ? publishedMs : createdMs;
    candidates.push({
      group,
      source,
      url,
      urlKey: mediaUrlKey(url),
      item,
      publishedAt: Number.isFinite(publishedMs) ? new Date(publishedMs).toISOString() : "",
      sortMs: Number.isFinite(sortMs) ? sortMs : 0,
      // Same title + body token rules as Top keywords; the body and collector keyword
      // stay server-side and are never serialized to the client.
      tokens: new Set(
        termCounts([{ title: item.title, body: `${item.body ?? ""} ${item.keyword ?? ""}` }]).keys(),
      ),
    });
  }
  candidates.sort((a, b) => b.sortMs - a.sortMs);

  const byTerm: Record<string, RelatedMediaGroup[]> = {};
  for (const word of terms) {
    const needle = word.trim().toLowerCase();
    if (!needle) continue;
    const buckets: Record<RelatedMediaGroupKey, RelatedMediaItem[]> = {
      videos: [],
      news: [],
      ads: [],
    };
    const seen: Record<RelatedMediaGroupKey, Set<string>> = {
      videos: new Set(),
      news: new Set(),
      ads: new Set(),
    };
    for (const candidate of candidates) {
      if (buckets[candidate.group].length >= 5) continue;
      if (!candidate.tokens.has(needle)) continue;
      if (seen[candidate.group].has(candidate.urlKey)) continue;
      seen[candidate.group].add(candidate.urlKey);
      buckets[candidate.group].push({
        url: candidate.url,
        title: decodeHtmlText(candidate.item.title).trim() || sourceLabel(candidate.source),
        publisher:
          decodeHtmlText(candidate.item.author ?? "").trim() || sourceLabel(candidate.source),
        publishedAt: candidate.publishedAt,
        metric: mediaMetric(candidate.item),
        thumbnail: youtubeThumbnail(candidate.item, candidate.source),
        source: candidate.source,
      });
    }
    byTerm[word] = RELATED_MEDIA_GROUPS.filter((key) => buckets[key].length > 0).map((key) => ({
      key,
      items: buckets[key],
    }));
  }
  return byTerm;
}

export function extractYoutubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = parsed.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split("/").filter(Boolean);
      if ((parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") && parts[1]) {
        return /^[A-Za-z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function BentoSignalsKpi({
  data,
  sources,
  deltaPct,
  newItems24h = 0,
  viewsPerDay = 0,
  itemsHref,
  termsHref,
  sourcesHref,
  topReachHref,
  lang,
}: {
  data: Summary;
  sources: [string, number][];
  deltaPct: number | null;
  newItems24h?: number;
  viewsPerDay?: number;
  itemsHref: string;
  termsHref: string;
  sourcesHref: string;
  topReachHref: string;
  lang: Lang;
}) {
  const th = lang === "th";
  const number = new Intl.NumberFormat(lang);
  const compact = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const totalSourcesCount = Math.max(
    1,
    sources.reduce((sum, [, count]) => sum + count, 0),
  );
  // Tooltip, segment width and legend all use this one share so a small source
  // is never inflated or reduced to exactly zero.
  const sourceShare = (count: number) => count / totalSourcesCount;
  const sourceShareLabel = (count: number) => {
    const pct = sourceShare(count) * 100;
    return pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
  };
  const segColors = ["bento-seg-0", "bento-seg-1", "bento-seg-2", "bento-seg-3"];
  const dotColors = ["bento-dot-cobalt", "bento-dot-orange", "bento-dot-ink", "bento-dot-muted"];

  return (
    <section
      className="bento-tile bento-span-4 bento-row-1 bento-tile-b"
      aria-labelledby="bento-signals-title"
    >
      <div className="bento-tile-head">
        <h3 id="bento-signals-title" className="bento-tile-title">
          {tr(lang, "สัญญาณทั้งหมด")}
        </h3>
        {deltaPct !== null ? (
          <Badge
            variant="secondary"
            className={
              deltaPct > 0
                ? "bento-delta-up"
                : deltaPct < 0
                  ? "bento-delta-down"
                  : "bento-delta-neutral"
            }
            title={
              data.sampled
                ? th
                  ? `การเปลี่ยนแปลง 7 วันล่าสุดเทียบ 7 วันก่อน จากตัวอย่าง ${number.format(data.sampleSize)} รายการ`
                  : `Change over the last 7 days vs the prior 7 days, from a sample of ${number.format(data.sampleSize)} items`
                : th
                  ? "การเปลี่ยนแปลง 7 วันล่าสุดเทียบ 7 วันก่อน"
                  : "Change over the last 7 days vs the prior 7 days"
            }
          >
            {data.sampled ? (th ? "ตัวอย่าง " : "Sample ") : ""}
            {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
          </Badge>
        ) : data.sampled ? (
          <Badge variant="secondary" className="bento-delta-neutral">
            {th ? "ตัวอย่าง" : "Sample"}
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="bento-kpi-hero-row">
            <Link
              href={itemsHref}
              className="bento-kpi-hero no-underline"
              aria-label={`${th ? "รายการที่ใช้งานอยู่ ยอดรวมจริงในขอบเขตนี้" : "Active items, exact total in this scope"}: ${number.format(data.total)}`}
            >
              {number.format(data.total)}
            </Link>
            {!data.sampled && newItems24h > 0 ? (
              <Badge
                variant="secondary"
                className="bento-delta-up tabular-nums"
                title={th ? "รายการใหม่ในช่วง 24 ชั่วโมงล่าสุด" : "New items in the last 24 hours"}
              >
                {th
                  ? `+${number.format(newItems24h)} ใน 24 ชม.`
                  : `+${number.format(newItems24h)} in 24h`}
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-[var(--bento-muted)]">
            {th
              ? "รายการที่ใช้งานอยู่ · ยอดรวมจริงในขอบเขตนี้"
              : "Active items · exact total in this scope"}
          </p>
          {data.sampled ? (
            <p className="text-xs text-[var(--bento-muted)]">
              {trTemplate(lang, "สถิติแหล่งข่าว คีย์เวิร์ด และยอดวิวคำนวณจากตัวอย่าง {count} รายการ", {
                count: number.format(data.sampleSize),
              })}
            </p>
          ) : null}
        </div>

        {sources.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div
              className="bento-seg-bar"
              role="img"
              aria-label={
                data.sampled
                  ? th
                    ? "สัดส่วนตามแหล่งข่าวจากตัวอย่าง"
                    : "Source shares in the sample"
                  : tr(lang, "สัดส่วนตามแหล่งข่าว")
              }
            >
              {sources.slice(0, 4).map(([source, count], index) => {
                return (
                  <span
                    key={source}
                    className={`bento-seg-piece ${segColors[index % segColors.length]}`}
                    style={{ width: `${sourceShare(count) * 100}%` }}
                    title={`${sourceLabel(source)}: ${number.format(count)} (${sourceShareLabel(count)})`}
                  />
                );
              })}
            </div>
            <div className="bento-seg-legend">
              {sources.slice(0, 3).map(([source, count], index) => {
                return (
                  <span key={source} className="bento-seg-legend-item">
                    <span
                      className={`bento-dot ${dotColors[index % dotColors.length]}`}
                      aria-hidden="true"
                    />
                    <span>
                      {sourceLabel(source)} {sourceShareLabel(count)}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--bento-muted)]">
            {th ? "ยังไม่มีสัญญาณที่เก็บไว้" : "No collected signals yet."}
          </p>
        )}
      </div>

      <div className="bento-kpi-subgrid">
        <Link href={termsHref} className="bento-kpi-sub">
          <span>{tr(lang, "คีย์เวิร์ด")}</span>
          <strong>{number.format(data.keywords)}</strong>
        </Link>
        <Link href={sourcesHref} className="bento-kpi-sub">
          <span>{tr(lang, "แหล่งข่าว")}</span>
          <strong>{number.format(sources.length)}</strong>
        </Link>
        <Link href={topReachHref} className="bento-kpi-sub">
          <span>{tr(lang, "ยอดวิวรวม")}</span>
          <strong>{compact.format(data.metrics.views)}</strong>
          {viewsPerDay > 0 ? (
            <span className="bento-kpi-velocity tabular-nums">
              {th ? `${compact.format(viewsPerDay)}/วัน` : `${compact.format(viewsPerDay)}/d`}
            </span>
          ) : null}
        </Link>
      </div>
    </section>
  );
}

export function BentoTrendingKeywords({
  topTerms,
  termMomentum = {},
  termsHref,
  itemTermHref,
  mediaItems = [],
  platform,
  sampled = false,
  sampleSize = 0,
  lang,
}: {
  topTerms: [string, number][];
  termMomentum?: Record<string, TermMomentum>;
  termsHref: string;
  itemTermHref: (word: string) => string;
  mediaItems?: Item[];
  platform?: string;
  sampled?: boolean;
  sampleSize?: number;
  lang: Lang;
}) {
  const th = lang === "th";
  const filtered = topTerms.filter(([word]) => isMeaningfulKeyword(word)).slice(0, 4);
  const totalCount = Math.max(
    1,
    filtered.reduce((sum, [, count]) => sum + count, 0),
  );
  const maxCount = Math.max(1, filtered[0]?.[1] ?? 1);
  const platformKey = (platform ?? "").trim().toLowerCase();
  const related = buildRelatedMedia(
    filtered.map(([word]) => word),
    mediaItems,
    platformKey,
  );
  const platformFiltered = Boolean(platformKey && platformKey !== "all");
  const clientTerms: RelatedMediaTerm[] = filtered.map(([word, count], index) => {
    const momentum = termMomentum[word.toLowerCase()];
    const momentumText = momentum?.isNew
      ? th
        ? "ใหม่"
        : "New"
      : momentum && momentum.deltaPct !== null && momentum.deltaPct !== 0
        ? `${momentum.deltaPct > 0 ? "+" : ""}${momentum.deltaPct}%`
        : null;
    const momentumTone =
      momentum?.isNew || (momentum?.deltaPct ?? 0) > 0
        ? "is-up"
        : (momentum?.deltaPct ?? 0) < 0
          ? "is-down"
          : "";
    return {
      word,
      href: itemTermHref(word),
      share: Math.round((count / totalCount) * 100),
      heightPct: Math.max(36, Math.round((count / maxCount) * 100)),
      isTop: index === 0,
      momentumText,
      momentumTone,
      groups: related[word] ?? [],
    };
  });

  return (
    <section
      className="bento-tile bento-span-4 bento-tile-h"
      aria-labelledby="bento-keywords-title"
    >
      <div className="bento-tile-head">
        <h3 id="bento-keywords-title" className="bento-tile-title">
          {tr(lang, "คำยอดนิยม")}
        </h3>
        <Link href={termsHref} className="bento-tile-link">
          {tr(lang, "ดูทั้งหมด")}
        </Link>
      </div>

      {filtered.length > 0 ? (
        <RelatedMediaBars
          terms={clientTerms}
          lang={lang}
          sampled={sampled}
          sampleSize={sampleSize}
          platformFiltered={platformFiltered}
        />
      ) : (
        <div className="bento-empty">
          <p>
            {th ? "ยังไม่มีคำยอดนิยมที่ผ่านการกรองในขอบเขตนี้" : "No trending keywords in this scope yet."}
          </p>
        </div>
      )}
    </section>
  );
}

export function BentoTopVideos({ items, lang }: { items: Item[]; lang: Lang }) {
  const th = lang === "th";
  const compact = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  const seen = new Set<string>();
  const videos: Array<{ item: Item; thumb: string; reach: number }> = [];
  for (const item of items) {
    const ytId = extractYoutubeId(item.url);
    const thumb = ytId
      ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`
      : item.asset && /^https?:\/\//i.test(item.asset)
        ? item.asset
        : null;
    if (!thumb) continue;
    const dedupeKey = ytId ?? item.url;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const reach = Number(item.views ?? item.score ?? 0) || 0;
    videos.push({ item, thumb, reach });
  }

  videos.sort((a, b) => b.reach - a.reach);
  const topVideos = videos.slice(0, 6);
  if (topVideos.length === 0) return null;

  return (
    <section className="bento-tile bento-span-12 bento-tile-i" aria-labelledby="bento-videos-title">
      <div className="bento-tile-head">
        <h3 id="bento-videos-title" className="bento-tile-title">
          {th ? "วิดีโอเด่น" : "Top videos"}
        </h3>
        <Link href="/live/items?source=youtube" className="bento-tile-link">
          {th ? `ดูทั้งหมด (${videos.length})` : `View all (${videos.length})`}
        </Link>
      </div>
      <div className="bento-videos-grid">
        {topVideos.map(({ item, thumb, reach }) => (
          <a
            key={item.id ?? item.url}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="bento-video-card"
          >
            {/* biome-ignore lint/performance/noImgElement: external YouTube thumbnails are not covered by next.config image domains */}
            <img
              src={thumb}
              alt=""
              aria-hidden="true"
              width={96}
              height={54}
              loading="lazy"
              className="bento-video-thumb"
            />
            <div className="bento-video-meta">
              <span className="bento-video-title">{item.title}</span>
              <span className="bento-video-sub">
                {item.author || sourceLabel(item.source)}
                {item.keyword ? ` / ${item.keyword}` : ""}
              </span>
            </div>
            {reach > 0 ? <span className="bento-video-reach">{compact.format(reach)}</span> : null}
          </a>
        ))}
      </div>
    </section>
  );
}

/** Legacy exports preserved for compatibility. */
export function OverviewBrief({
  keyword,
  period,
  workspaceName,
  personaReady,
  controlsSlot,
  lang,
}: {
  keyword: string;
  period: string;
  workspaceName?: string | null;
  personaReady?: boolean;
  controlsSlot: ReactNode;
  lang: Lang;
}) {
  return (
    <header className="overview-header">
      <div className="overview-header-main">
        <span className="overview-workspace-label">{workspaceName?.trim() || "TrendRail"}</span>
        <span className="overview-keyword">{keyword}</span>
        <span className="overview-period">{period}</span>
        {personaReady === false ? (
          <Link className="overview-setup-link" href="/live/settings?section=business">
            {lang === "th" ? "ตั้งค่า Business Persona" : "Set up Business Persona"}
          </Link>
        ) : null}
      </div>
      {controlsSlot}
    </header>
  );
}

export function OverviewStory({
  latest,
  sampled,
  scoped,
  collect,
  lang,
}: {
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
          <p className="brief-kicker">{t(sampled ? "บันทึกล่าสุดในชุดตัวอย่าง" : "รายการที่เก็บล่าสุด")}</p>
          <h3 id="brief-title">
            <a href={latest.url} title={latest.title} target="_blank" rel="noopener noreferrer">
              {latest.title}
            </a>
          </h3>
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
        </>
      ) : (
        <h3 id="brief-title">
          {t(scoped ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ยังไม่มีรายการที่เก็บไว้")}
          {collect ? "" : ""}
        </h3>
      )}
    </article>
  );
}

export function OverviewSources({
  data,
  sources,
  lang,
}: {
  data: Summary;
  sources: [string, number][];
  lang: Lang;
}) {
  if (!sources.length) return null;
  const t = (copy: string) => tr(lang, copy);
  const number = new Intl.NumberFormat(lang);
  return (
    <section className="brief-sources" aria-labelledby="brief-sources-title">
      <h3 id="brief-sources-title">{t("จำนวนรายการตามแหล่งข่าว")}</h3>
      <ul>
        {sources.map(([source, count]) => (
          <li key={source}>
            <span className="brief-source-label">
              <SourceIcon source={source} size={16} />
              {sourceLabel(source)}
            </span>
            <span className="brief-track" aria-hidden="true">
              <i style={{ width: `${(count / Math.max(1, sources[0][1])) * 100}%` }} />
            </span>
            <b>{number.format(count)}</b>
          </li>
        ))}
      </ul>
      {data.metrics.likes > 0 ? <small>{number.format(data.metrics.likes)}</small> : null}
    </section>
  );
}
