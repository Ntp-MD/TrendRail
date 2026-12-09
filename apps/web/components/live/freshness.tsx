"use client";

import { useEffect, useState } from "react";

import { useLang } from "@/components/i18n/language-provider";
import { type Lang, tr, trTemplate } from "@/lib/i18n";

const STALE_MS = 48 * 60 * 60 * 1000;

/**
 * Relative label for the newest saved item's created_at. Empty for an invalid or
 * future timestamp so the chip never claims an update that has not happened yet.
 */
function relative(at: string, lang: Lang, now = Date.now()): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then) || then > now) return "";
  const elapsedMs = now - then;
  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 60) return trTemplate(lang, "{minutes} นาทีที่แล้ว", { minutes: String(minutes) });
  const hours = Math.floor(elapsedMs / 3_600_000);
  if (hours < 48) return trTemplate(lang, "{hours} ชั่วโมงที่แล้ว", { hours: String(hours) });
  return trTemplate(lang, "{days} วันที่แล้ว", {
    days: String(Math.floor(elapsedMs / 86_400_000)),
  });
}

/**
 * "Last saved X ago" chip for the latest saved item's created_at; client-side so the
 * label stays fresh without a reload. Absent, invalid, and future timestamps are omitted.
 */
export function Freshness({ at }: { at: string | null }) {
  const lang = useLang();
  const [label, setLabel] = useState("");
  const [labelAt, setLabelAt] = useState<string | null>(null);
  // The title uses the viewer's timezone; defer it until after mount so SSR and the
  // first client render agree (server timezone differs from the viewer's).
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (!at) return;
    const then = Date.parse(at);
    if (!Number.isFinite(then)) return;
    setMounted(true);
    const update = () => {
      const now = Date.now();
      const next = relative(at, lang, now);
      setLabel(next);
      setLabelAt(next ? at : null);
    };
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [at, lang]);

  if (!at) return null;
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return null;
  // Do not render the prefix before a valid, past label exists.
  if (!mounted || !label || labelAt !== at || then > Date.now()) return null;

  const stale = mounted && Date.now() - then > STALE_MS;
  return (
    <span
      className={`freshness${stale ? " stale" : ""}`}
      title={mounted ? new Date(at).toLocaleString(lang === "en" ? "en-GB" : "th-TH") : undefined}
    >
      <i aria-hidden="true" />
      {tr(lang, "บันทึกล่าสุด")} {label}
    </span>
  );
}
