import type { Lang } from "@/lib/i18n";

/** Shared display date: en-GB medium for English, th-TH for Thai. */
export function formatDate(value: string | Date | null | undefined, lang: Lang): string {
  if (!value) return "—";
  const raw =
    value instanceof Date
      ? value
      : new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(raw.getTime())) return String(value);
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(raw);
}
