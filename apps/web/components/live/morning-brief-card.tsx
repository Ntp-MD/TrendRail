"use client";

import { cn } from "cn";
import { Check, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Lang } from "@/lib/i18n";
import type {
  InPlatformBriefSignal,
  InPlatformCalendarMoment,
} from "@/lib/phase4/in-platform-brief";

const TITLE_ID = "in-platform-morning-brief-title";
const SIGNALS_TITLE_ID = "in-platform-morning-brief-signals-title";
const CALENDAR_TITLE_ID = "in-platform-morning-brief-calendar-title";

export type MorningBriefCardProps = {
  lang: Lang;
  generatedDate: string;
  signals: InPlatformBriefSignal[];
  calendarMoments: InPlatformCalendarMoment[];
  /** DB read failed — distinct from a confirmed zero-signal result. */
  unavailable: boolean;
};

function copy(lang: Lang, thai: string, english: string): string {
  return lang === "th" ? thai : english;
}

/** Bangkok civil date (YYYY-MM-DD) as a UTC-midnight Date, or null when malformed. */
function civilDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function formatBangkokDate(value: string, lang: Lang): string {
  const parsed = civilDate(value);
  if (!parsed) return value;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatShortDate(value: string, lang: Lang): string {
  const parsed = civilDate(value);
  if (!parsed) return value;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

function formatPublishedAt(value: string | null, lang: Lang): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(new Date(ms));
}

function tierLabel(tier: string, verifiedSourceCount: number, lang: Lang): string {
  if (tier === "high_consensus") {
    if (verifiedSourceCount <= 1) {
      return copy(lang, "แหล่งข้อมูลทางการ (ยืนยันแล้ว)", "Official authority (verified)");
    }
    return copy(lang, "ฉันทามติสูง (ยืนยันแล้ว)", "High consensus (verified)");
  }
  return copy(lang, "ยืนยันโดยหลายแหล่ง", "Corroborated");
}

function relativeDayLabel(daysUntil: number, lang: Lang): string {
  if (daysUntil <= 0) return copy(lang, "วันนี้", "Today");
  if (daysUntil === 1) return copy(lang, "พรุ่งนี้", "Tomorrow");
  return copy(lang, `อีก ${daysUntil} วัน`, `in ${daysUntil} days`);
}

function chatHref(prompt: string): string {
  return `/live/chat?handoffPrompt=${encodeURIComponent(prompt)}`;
}

const PUBLISHER_LABELS: Record<string, string> = {
  "api.worldbank.org": "World Bank",
  "data.worldbank.org": "World Bank",
  "api.frankfurter.dev": "Frankfurter FX",
  "marketingoops.com": "Marketing Oops!",
  "brandbuffet.in.th": "Brand Buffet",
  "brandinside.asia": "Brand Inside",
  "techsauce.co": "TechSauce",
  "thumbsup.in.th": "Thumbs Up",
  "thestandard.co": "The Standard",
};

function publisherLabel(domain: string): string {
  const clean = domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  return PUBLISHER_LABELS[clean] ?? domain;
}

function formatDecimalPercent(raw: string): string {
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return raw;
  return `${value.toFixed(2)}%`;
}

/** Humanizes raw statistical indicator titles (e.g., World Bank) into executive copy without altering verified values. */
function formatExecutiveTitle(title: string, lang: Lang): string {
  const inflation = title.match(
    /^Thailand Inflation, consumer prices \(annual %\):\s*(-?\d+(?:\.\d+)?)%\s+in\s+(\d{4})\s+\(World Bank\)$/i,
  );
  if (inflation) {
    const [, pct, year] = inflation;
    return lang === "th"
      ? `อัตราเงินเฟ้อไทย ${formatDecimalPercent(pct)} ในปี ${year} (World Bank)`
      : `Thailand annual inflation at ${formatDecimalPercent(pct)} in ${year} (World Bank)`;
  }

  const internet = title.match(
    /^Thailand Individuals using the Internet \(% of population\):\s*(-?\d+(?:\.\d+)?)%\s+in\s+(\d{4})\s+\(World Bank\)$/i,
  );
  if (internet) {
    const [, pct, year] = internet;
    return lang === "th"
      ? `คนไทยใช้งานอินเทอร์เน็ต ${formatDecimalPercent(pct)} ของประชากร ในปี ${year} (World Bank)`
      : `Thailand internet usage reached ${formatDecimalPercent(pct)} of population in ${year} (World Bank)`;
  }

  const gdp = title.match(
    /^Thailand GDP growth \(annual %\):\s*(-?\d+(?:\.\d+)?)%\s+in\s+(\d{4})\s+\(World Bank\)$/i,
  );
  if (gdp) {
    const [, pct, year] = gdp;
    return lang === "th"
      ? `การเติบโต GDP ไทย ${formatDecimalPercent(pct)} ในปี ${year} (World Bank)`
      : `Thailand annual GDP growth at ${formatDecimalPercent(pct)} in ${year} (World Bank)`;
  }

  return title;
}

/** Trims repetitive machine-formatted World Bank indicator metadata while keeping verified source context. */
function formatExecutiveSummary(summary: string | null, lang: Lang): string | null {
  if (!summary) return null;
  const wbMatch = summary.match(
    /^World Bank indicator\s+([A-Z0-9._-]+)\s+[—–-]\s+(.+?):\s*(-?\d+(?:\.\d+)?)\s*%\s*\(year\s+(\d{4})\)/i,
  );
  if (wbMatch) {
    const [, , label, pct, year] = wbMatch;
    return lang === "th"
      ? `ข้อมูลทางการจาก World Bank ปี ${year}: ${formatDecimalPercent(pct)} ใช้เป็นฐานอ้างอิงด้านกำลังซื้อและพฤติกรรมตลาดไทย`
      : `Official World Bank data (${year}): ${label} at ${formatDecimalPercent(pct)}.`;
  }
  return summary;
}

type CreateState = "idle" | "busy" | "done";

function CreateSignalTaskButton({
  signal,
  title,
  summary,
  lang,
}: {
  signal: InPlatformBriefSignal;
  title: string;
  summary: string | null;
  lang: Lang;
}) {
  const [state, setState] = useState<CreateState>("idle");
  const [notice, setNotice] = useState<string | null>(null);

  async function createTask() {
    if (state !== "idle") return;
    setNotice(null);
    setState("busy");
    try {
      const rationale = [summary, signal.sourceUrl].filter(Boolean).join("\n").slice(0, 1000);
      const res = await fetch("/api/lead/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.slice(0, 300),
          rationale,
          priority: signal.confidenceTier === "high_consensus" ? "high" : "medium",
        }),
      });
      if (res.ok) {
        setState("done");
        return;
      }
      setState("idle");
      if (res.status === 401) {
        setNotice(
          copy(lang, "เข้าสู่ระบบก่อนเพื่อสร้างงานจากสัญญาณนี้", "Sign in to turn this signal into a task."),
        );
      } else if (res.status === 403) {
        setNotice(
          copy(
            lang,
            "บัญชีนี้ไม่มีสิทธิ์สร้างงานในพื้นที่ทำงานนี้",
            "This account cannot create tasks in this workspace.",
          ),
        );
      } else {
        setNotice(
          copy(
            lang,
            "สร้างงานไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
            "Could not create this task. Please try again.",
          ),
        );
      }
    } catch {
      setState("idle");
      setNotice(
        copy(
          lang,
          "สร้างงานไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
          "Could not create this task. Please try again.",
        ),
      );
    }
  }

  const label =
    state === "done"
      ? copy(lang, "สร้างงานแล้ว", "Task created")
      : state === "busy"
        ? copy(lang, "กำลังสร้างงาน…", "Creating task…")
        : copy(lang, "สร้างงาน", "Create task");

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <Button
        type="button"
        className={cn("tr-pressable min-h-11", state === "done" && "tr-confirm-settle")}
        disabled={state !== "idle"}
        aria-busy={state === "busy"}
        onClick={() => void createTask()}
      >
        {state === "done" ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
        {label}
      </Button>
      {notice ? (
        <span role="status" className="min-w-0 text-sm text-destructive [overflow-wrap:anywhere]">
          {notice}
        </span>
      ) : null}
    </span>
  );
}

/** Follow-up question in the same executive wording the card shows, never raw indicator codes. */
function signalHandoffPrompt(
  title: string,
  summary: string | null,
  source: string,
  lang: Lang,
): string {
  const lines = [
    copy(
      lang,
      `ช่วยสรุปสัญญาณตลาดนี้และเสนอสิ่งที่ธุรกิจของฉันควรทำต่อ: ${title}`,
      `Summarize this market signal and suggest what my business should do next: ${title}`,
    ),
  ];
  if (summary && summary !== title) lines.push(summary);
  lines.push(copy(lang, `แหล่งที่มา: ${source}`, `Source: ${source}`));
  return lines.join("\n").slice(0, 500);
}

function SignalItem({ signal, lang }: { signal: InPlatformBriefSignal; lang: Lang }) {
  const publishedLabel = formatPublishedAt(signal.publishedAt, lang);
  const displayTitle = formatExecutiveTitle(signal.title, lang);
  const displaySummary = formatExecutiveSummary(signal.summary, lang);
  const sourceName = publisherLabel(signal.sourceDomain);
  const handoffPrompt =
    displayTitle !== signal.title
      ? signalHandoffPrompt(displayTitle, displaySummary, sourceName, lang)
      : signal.chatPrompt;
  return (
    <li className="tr-surface-lift flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Badge variant={signal.confidenceTier === "high_consensus" ? "default" : "secondary"}>
          {tierLabel(signal.confidenceTier, signal.verifiedSourceCount, lang)}
        </Badge>
        <Badge variant="outline">
          {copy(
            lang,
            `แหล่งที่ยืนยันแล้ว ${signal.verifiedSourceCount} แหล่ง`,
            `${signal.verifiedSourceCount} verified sources`,
          )}
        </Badge>
        {publishedLabel ? (
          <time
            dateTime={signal.publishedAt ?? undefined}
            className="text-xs text-muted-foreground tabular-nums"
          >
            {publishedLabel}
          </time>
        ) : null}
      </div>

      <h4 className="min-w-0 text-base leading-snug font-medium [overflow-wrap:anywhere]">
        {displayTitle}
      </h4>

      {displaySummary ? (
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {displaySummary}
        </p>
      ) : null}

      {signal.matchedTerms.length > 0 ? (
        <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {copy(lang, "ตรงกับโปรไฟล์: ", "Matches your profile: ")}
          {signal.matchedTerms.slice(0, 3).join(", ")}
        </p>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <a
          href={signal.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{sourceName}</span>
        </a>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Link
          href={chatHref(handoffPrompt)}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "tr-pressable min-h-11",
          )}
        >
          {copy(lang, "ถาม Raily ต่อ", "Ask Raily")}
        </Link>
        <CreateSignalTaskButton
          signal={signal}
          title={displayTitle}
          summary={displaySummary}
          lang={lang}
        />
      </div>
    </li>
  );
}

function HonestState({ lang, title, body }: { lang: Lang; title: string; body: string }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-xl border p-4">
      <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{title}</p>
      <p className="min-w-0 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
        {body}
      </p>
      <Link
        href="/live/chat"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11")}
      >
        {copy(lang, "ถาม Raily", "Ask Raily")}
      </Link>
    </div>
  );
}

export function MorningBriefCard({
  lang,
  generatedDate,
  signals,
  calendarMoments,
  unavailable,
}: MorningBriefCardProps) {
  const title = copy(lang, "Morning Brief ประจำวัน", "Daily Morning Brief");

  return (
    <section aria-labelledby={TITLE_ID} className="tr-fade-rise min-w-0">
      <Card>
        <CardHeader>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <CardTitle>
                <h2 id={TITLE_ID}>{title}</h2>
              </CardTitle>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge variant="outline" className="min-w-0">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {formatBangkokDate(generatedDate, lang)}
                    {` · ${copy(lang, "กรุงเทพฯ", "Asia/Bangkok")}`}
                  </span>
                </Badge>
              </div>
            </div>
            <nav
              aria-label={copy(lang, "ทางลัด Morning Brief", "Morning Brief shortcuts")}
              className="flex min-w-0 flex-wrap items-center gap-2"
            >
              <Link
                href="/live/chat"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11")}
              >
                {copy(lang, "คุยกับ Raily", "Chat with Raily")}
              </Link>
            </nav>
          </div>
        </CardHeader>

        <CardContent>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              <h3 id={SIGNALS_TITLE_ID} className="text-sm font-semibold">
                {copy(lang, "สัญญาณยืนยันยอดนิยม 3 อันดับ", "Top 3 verified consensus signals")}
              </h3>

              {unavailable ? (
                <HonestState
                  lang={lang}
                  title={copy(
                    lang,
                    "โหลดสัญญาณ Morning Brief ไม่สำเร็จชั่วคราว",
                    "Morning Brief signals are temporarily unavailable",
                  )}
                  body={copy(
                    lang,
                    "ยังยืนยันสัญญาณล่าสุดให้ไม่ได้ในตอนนี้ ลองถาม Raily โดยตรง หรือกลับมาดูอีกครั้งภายหลัง",
                    "The latest verified signals could not be loaded right now. Ask Raily directly, or check back later.",
                  )}
                />
              ) : signals.length === 0 ? (
                <HonestState
                  lang={lang}
                  title={copy(lang, "ยังไม่มีสัญญาณที่ยืนยันได้ในวันนี้", "No verified signals today")}
                  body={copy(
                    lang,
                    "เมื่อมีสัญญาณที่ผ่านการยืนยันจากหลายแหล่ง ระบบจะแสดง 3 อันดับแรกที่นี่ ลองถาม Raily เพื่อสำรวจตลาดตอนนี้",
                    "When multi-source verified signals arrive, the top 3 will appear here. Ask Raily to explore the market now.",
                  )}
                />
              ) : (
                <ol
                  className="tr-stagger-list flex min-w-0 flex-col gap-4"
                  aria-labelledby={SIGNALS_TITLE_ID}
                >
                  {signals.map((signal) => (
                    <SignalItem key={signal.id} signal={signal} lang={lang} />
                  ))}
                </ol>
              )}
            </div>

            {calendarMoments.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-2">
                <h3 id={CALENDAR_TITLE_ID} className="text-sm font-semibold">
                  {copy(
                    lang,
                    "ปฏิทินการตลาดไทย 14 วันข้างหน้า",
                    "Upcoming Thai marketing calendar (14 days)",
                  )}
                </h3>
                <ul
                  className="tr-stagger-list flex min-w-0 flex-wrap gap-2"
                  aria-labelledby={CALENDAR_TITLE_ID}
                >
                  {calendarMoments.map((moment) => (
                    <li key={`${moment.date}-${moment.kind}`} className="min-w-0">
                      <Link
                        href={chatHref(moment.chatPrompt)}
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "tr-surface-lift tr-pressable min-h-11 h-auto flex-wrap px-3 py-2 whitespace-normal",
                        )}
                      >
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <time
                              dateTime={moment.date}
                              className="shrink-0 font-medium tabular-nums"
                            >
                              {formatShortDate(moment.date, lang)}
                            </time>
                            <Badge variant="secondary">
                              {relativeDayLabel(moment.daysUntil, lang)}
                            </Badge>
                          </span>
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            {lang === "th" ? moment.labelTh : moment.labelEn}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

/** Localized Suspense placeholder matching the loaded card's geometry. */
export function MorningBriefCardFallback({ lang }: { lang: Lang }) {
  return (
    <section aria-labelledby={TITLE_ID} aria-busy="true" className="min-w-0">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id={TITLE_ID}>{copy(lang, "Morning Brief ประจำวัน", "Daily Morning Brief")}</h2>
          </CardTitle>
          <CardDescription>
            <Skeleton aria-hidden="true" className="h-4 w-48 max-w-full" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div aria-hidden="true" className="flex min-w-0 flex-col gap-4">
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-11 w-40" />
          </div>
          <p className="sr-only">
            {copy(lang, "กำลังโหลด Morning Brief…", "Loading Morning Brief…")}
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
