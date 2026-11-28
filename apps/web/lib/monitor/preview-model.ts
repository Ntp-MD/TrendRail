import type { Lang } from "@/lib/i18n";

export type BilingualText = {
  th: string;
  en: string;
};

export type MonitorConnectionMode = "offline" | "online";

export type WatchStatus = "watching" | "paused";

export type MonitorObservation = {
  checkId: string;
  evidenceId: string;
  observedAt: string;
  outcome: "observed" | "read_failed";
  amount: number | null;
  currency: "THB";
  portion: BilingualText;
  sourceUrl: string;
  quote: BilingualText;
  note?: BilingualText;
};

export type MonitorMenuTarget = {
  id: string;
  savedSearchId: string;
  shopName: BilingualText;
  menuName: BilingualText;
  portion: BilingualText;
  sourceUrl: string;
  initialWatchStatus: WatchStatus;
  lastSuccessfulReadingAt: string;
  observations: MonitorObservation[];
};

export type MonitorSavedSearch = {
  id: string;
  title: BilingualText;
  query: BilingualText;
  savedAt: string;
  menuIds: string[];
};

export type MonitorQueuedCheck = {
  jobLabel: string;
  menuId: string;
  queuedAt: string;
  requestedBy: BilingualText;
};

export type MonitorPreviewFixture = {
  ownerQuestion: BilingualText;
  workerLabel: BilingualText;
  monitorLastContact: Record<MonitorConnectionMode, string>;
  savedSearches: MonitorSavedSearch[];
  menus: MonitorMenuTarget[];
  queuedCheck: MonitorQueuedCheck;
};

export type DerivedPriceChange = {
  previous: (MonitorObservation & { amount: number }) | null;
  latest: (MonitorObservation & { amount: number }) | null;
  delta: number | null;
  comparable: boolean;
  latestFailed: boolean;
};

const BANGKOK_OFFSET_MS = 7 * 3_600_000;
const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const MONTHS_TH = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

/** Pick the active language variant from a bilingual fixture entry. */
export function pickBilingual(copy: BilingualText, lang: Lang): string {
  return lang === "th" ? copy.th : copy.en;
}

/** Format an ISO UTC timestamp deterministically in UTC+7 for SSR-safe hydration. */
export function formatBangkokTimestamp(iso: string, lang: Lang): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  const shifted = new Date(parsed + BANGKOK_OFFSET_MS);
  const day = shifted.getUTCDate();
  const monthIndex = shifted.getUTCMonth();
  const year = shifted.getUTCFullYear();
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  if (lang === "th") {
    const month = MONTHS_TH[monthIndex] ?? "";
    return `${day} ${month} ${year}, ${hours}:${minutes} น. (UTC+7)`;
  }
  const month = MONTHS_EN[monthIndex] ?? "";
  return `${day} ${month} ${year}, ${hours}:${minutes} (UTC+7)`;
}

/** Format a numeric THB price cleanly without mutating currency semantics. */
export function formatThb(amount: number): string {
  return `THB ${amount.toLocaleString("en-US")}`;
}

/** Derive the latest comparable price transition while preserving failed-read visibility. */
export function derivePriceChange(observations: MonitorObservation[]): DerivedPriceChange {
  const latestFailed = observations.at(-1)?.outcome === "read_failed";
  const observed = observations.filter(
    (entry): entry is MonitorObservation & { amount: number } =>
      entry.outcome === "observed" && typeof entry.amount === "number",
  );
  const latest = observed.at(-1) ?? null;
  const previous = observed.length >= 2 ? (observed[observed.length - 2] ?? null) : null;
  const comparable = Boolean(
    previous &&
      latest &&
      previous.portion.en === latest.portion.en &&
      previous.currency === latest.currency,
  );
  const delta = comparable && previous && latest ? latest.amount - previous.amount : null;
  return {
    previous,
    latest,
    delta,
    comparable,
    latestFailed,
  };
}
