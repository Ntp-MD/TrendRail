import "server-only";

import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getOrCreateWeeklyForecast,
  type WeeklyForecastReady,
  type WeeklyForecastResult,
} from "@/lib/forecast/weekly-forecast";
import type { Lang } from "@/lib/i18n";

/**
 * Cached bilingual weekly forecast for the verified active workspace.
 * Server component: the Overview page passes its already-resolved workspace
 * and language, and this card is the sole lazy entry point through
 * `getOrCreateWeeklyForecast` — no click, client bundle, or direct model call.
 * Rendered inside a Suspense boundary so a slow or pending forecast never
 * blocks the rest of Overview. Unavailable stays separate from a ready
 * calendar-only forecast: no fake days, weather, or zero placeholders.
 */

const TITLE_ID = "weekly-forecast-title";

function copy(lang: Lang, thai: string, english: string): string {
  return lang === "th" ? thai : english;
}

/** Bangkok civil date (YYYY-MM-DD) as a UTC-midnight Date, or null when malformed. */
function civilDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function formatWeekday(date: string, lang: Lang): string {
  const parsed = civilDate(date);
  if (!parsed) return date;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

function formatFullDay(date: string, lang: Lang): string {
  const parsed = civilDate(date);
  if (!parsed) return date;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatGeneratedAt(value: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(new Date(value));
}

/** Human source name for a provenance URL: its hostname, else the raw value. */
function sourceName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Only a complete, datable ready result renders days; anything else is unavailable. */
function usableReady(result: WeeklyForecastResult, lang: Lang): WeeklyForecastReady | null {
  if (result.status !== "ready") return null;
  if (result.days.length !== 7 || !result.days.every((day) => civilDate(day.date))) return null;
  if (!Number.isFinite(Date.parse(result.generatedAt))) return null;
  const recommendation = lang === "th" ? result.recommendationTh : result.recommendationEn;
  return recommendation.trim() ? result : null;
}

function ForecastCardShell({
  lang,
  description,
  busy = false,
  children,
}: {
  lang: Lang;
  description: ReactNode;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={TITLE_ID} aria-busy={busy || undefined}>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id={TITLE_ID}>{copy(lang, "พยากรณ์รายสัปดาห์", "Weekly forecast")}</h2>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  );
}

/** Localized Suspense placeholder while the cached forecast resolves. */
export function WeeklyForecastCardFallback({ lang }: { lang: Lang }) {
  return (
    <ForecastCardShell
      lang={lang}
      busy
      description={<Skeleton aria-hidden="true" className="h-4 w-48 max-w-full" />}
    >
      <div aria-hidden="true" className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <p className="sr-only">{copy(lang, "กำลังโหลดพยากรณ์รายสัปดาห์…", "Loading weekly forecast…")}</p>
    </ForecastCardShell>
  );
}

export async function WeeklyForecastCard({
  workspaceId,
  lang,
}: {
  /** Already-verified active workspace from Overview; blank renders nothing. */
  workspaceId: string;
  /** Language resolved by Overview via `getLang`, reused here unchanged. */
  lang: Lang;
}) {
  if (!workspaceId?.trim()) return null;

  const result = usableReady(await getOrCreateWeeklyForecast(workspaceId), lang);
  const timezoneLabel = copy(lang, "เวลาเอเชีย/กรุงเทพฯ", "Asia/Bangkok");

  if (!result) {
    return (
      <ForecastCardShell lang={lang} description={copy(lang, "สัปดาห์นี้", "This week")}>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="leading-relaxed break-words">
            {copy(lang, "พยากรณ์สัปดาห์นี้ยังไม่พร้อม", "This week's forecast is not ready yet.")}
          </p>
          <p className="leading-relaxed break-words text-muted-foreground">
            {copy(
              lang,
              "พยากรณ์รายสัปดาห์จัดทำในเช้าวันจันทร์ (เวลาเอเชีย/กรุงเทพฯ) โปรดกลับมาตรวจสอบอีกครั้งภายหลัง",
              "New weekly forecasts are prepared on Monday mornings (Asia/Bangkok). Please check back later.",
            )}
          </p>
        </div>
      </ForecastCardShell>
    );
  }

  const recommendation = lang === "th" ? result.recommendationTh : result.recommendationEn;
  const uncoveredDays = result.days.filter((day) => !day.holidayCoverage);

  return (
    <ForecastCardShell
      lang={lang}
      description={
        <>
          <time dateTime={result.weekStartDate}>{formatFullDay(result.weekStartDate, lang)}</time>
          {" – "}
          <time dateTime={result.weekEndDate}>{formatFullDay(result.weekEndDate, lang)}</time>
          {` · ${timezoneLabel}`}
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">
            {result.usedLlm
              ? copy(lang, "คำแนะนำที่สร้างโดย AI", "AI-generated recommendation")
              : copy(lang, "คำแนะนำจากปฏิทิน", "Calendar-based recommendation")}
          </p>
          <p className="leading-relaxed break-words">{recommendation}</p>
        </div>

        <ul
          aria-label={copy(lang, "วันในสัปดาห์นี้", "Days this week")}
          className="flex min-w-0 flex-col gap-2"
        >
          {result.days.map((day) => {
            const labels = day.labels.map((label) =>
              lang === "th" ? label.labelTh : label.labelEn,
            );
            return (
              <li key={day.date} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <time dateTime={day.date} className="shrink-0 font-medium tabular-nums">
                  {formatWeekday(day.date, lang)}
                </time>
                <span className="min-w-0 leading-relaxed break-words text-muted-foreground">
                  {labels.length > 0
                    ? labels.join(" · ")
                    : copy(lang, "ไม่มีวันสำคัญตามปฏิทิน", "No calendar highlight")}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="flex min-w-0 flex-col gap-2 text-sm text-muted-foreground">
          {uncoveredDays.length > 0 ? (
            <p className="leading-relaxed break-words">
              {copy(lang, "ยังไม่มีข้อมูลวันหยุดราชการสำหรับ ", "Holiday coverage is not available for ")}
              {uncoveredDays.map((day, index) => (
                <span key={day.date}>
                  {index > 0 ? " · " : null}
                  <time dateTime={day.date}>{formatWeekday(day.date, lang)}</time>
                </span>
              ))}
              {copy(
                lang,
                " จึงไม่แสดงวันหยุดราชการสำหรับวันเหล่านั้น",
                ". Public holidays are not shown for those dates.",
              )}
            </p>
          ) : null}
          <p className="leading-relaxed break-words">
            {copy(
              lang,
              "พยากรณ์นี้ใช้ข้อมูลปฏิทินเท่านั้น และไม่รวมข้อมูลสภาพอากาศ",
              "This forecast uses calendar data only and does not include weather data.",
            )}
          </p>
          {result.sources.length > 0 ? (
            <p className="leading-relaxed break-words">
              {`${copy(lang, "แหล่งข้อมูล", "Sources")}: `}
              {result.sources.map((url, index) => (
                <span key={url}>
                  {index > 0 ? " · " : null}
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-4"
                  >
                    {sourceName(url)}
                  </a>
                </span>
              ))}
            </p>
          ) : null}
          <p className="leading-relaxed break-words">
            {`${copy(lang, "สร้างเมื่อ", "Generated")} `}
            <time dateTime={result.generatedAt} className="tabular-nums">
              {formatGeneratedAt(result.generatedAt, lang)}
            </time>
            {` (${timezoneLabel})`}
          </p>
        </div>
      </div>
    </ForecastCardShell>
  );
}
