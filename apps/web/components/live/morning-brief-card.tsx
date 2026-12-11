"use client";

import { cn } from "cn";
import { ExternalLink } from "lucide-react";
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

function tierLabel(tier: string, lang: Lang): string {
  if (tier === "high_consensus") {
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

type CreateState = "idle" | "busy" | "done";

function CreateSignalTaskButton({ signal, lang }: { signal: InPlatformBriefSignal; lang: Lang }) {
  const [state, setState] = useState<CreateState>("idle");
  const [notice, setNotice] = useState<string | null>(null);

  async function createTask() {
    if (state !== "idle") return;
    setNotice(null);
    setState("busy");
    try {
      const rationale = [signal.summary, signal.sourceUrl]
        .filter(Boolean)
        .join("\n")
        .slice(0, 1000);
      const res = await fetch("/api/lead/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: signal.title.slice(0, 300),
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
        className="min-h-11"
        disabled={state !== "idle"}
        aria-busy={state === "busy"}
        onClick={() => void createTask()}
      >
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

function SignalItem({ signal, lang }: { signal: InPlatformBriefSignal; lang: Lang }) {
  const publishedLabel = formatPublishedAt(signal.publishedAt, lang);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Badge variant={signal.confidenceTier === "high_consensus" ? "default" : "secondary"}>
          {tierLabel(signal.confidenceTier, lang)}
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
        {signal.title}
      </h4>

      {signal.summary ? (
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {signal.summary}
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
          <span className="min-w-0 [overflow-wrap:anywhere]">{signal.sourceDomain}</span>
        </a>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Link
          href={chatHref(signal.chatPrompt)}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11")}
        >
          {copy(lang, "ถาม Raily ต่อ", "Ask Raily")}
        </Link>
        <CreateSignalTaskButton signal={signal} lang={lang} />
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
    <section aria-labelledby={TITLE_ID} className="min-w-0">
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
              <Link
                href="/live/settings?section=brief"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11")}
              >
                {copy(lang, "ตั้งค่า Brief", "Brief settings")}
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
                <ol className="flex min-w-0 flex-col gap-4" aria-labelledby={SIGNALS_TITLE_ID}>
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
                <ul className="flex min-w-0 flex-wrap gap-2" aria-labelledby={CALENDAR_TITLE_ID}>
                  {calendarMoments.map((moment) => (
                    <li key={`${moment.date}-${moment.kind}`} className="min-w-0">
                      <Link
                        href={chatHref(moment.chatPrompt)}
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "min-h-11 h-auto flex-wrap px-3 py-2 whitespace-normal",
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
