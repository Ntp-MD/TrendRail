"use client";

import { useEffect, useState } from "react";

import { useLang } from "@/components/i18n/language-provider";
import { type Lang, trTemplate } from "@/lib/i18n";

const STALE_MS = 48 * 60 * 60 * 1000;

function relative(at: string, lang: Lang): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return trTemplate(lang, "{minutes} นาทีที่แล้ว", { minutes: String(minutes) });
  const hours = Math.round(minutes / 60);
  if (hours < 48) return trTemplate(lang, "{hours} ชั่วโมงที่แล้ว", { hours: String(hours) });
  return trTemplate(lang, "{days} วันที่แล้ว", { days: String(Math.round(hours / 24)) });
}

/** "Updated X ago" chip; client-side so the label stays fresh without a reload. */
export function Freshness({ at }: { at: string | null }) {
  const lang = useLang();
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (!at) return;
    const update = () => setLabel(relative(at, lang));
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [at, lang]);

  if (!at) return null;
  const stale = Date.now() - Date.parse(at) > STALE_MS;
  return (
    <span
      className={`freshness${stale ? " stale" : ""}`}
      title={new Date(at).toLocaleString(lang === "en" ? "en-US" : "th-TH")}
    >
      <i aria-hidden="true" />
      {trTemplate(lang, "อัปเดต {label}", { label })}
    </span>
  );
}
