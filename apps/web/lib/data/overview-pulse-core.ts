import { type SourceStatus, sourceHealth } from "@/lib/data/source-health";
import type { Item } from "@/lib/types";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export type NextScanInfo = {
  kind: "pulse" | "price_watch" | "daily_monitor" | "daily_brief";
  labelTh: string;
  labelEn: string;
  nextAtIso: string;
  minutesUntil: number;
};

export type TermMomentum = {
  deltaPct: number | null;
  isNew: boolean;
};

export type PriceWatchTargetLike = {
  offerLabel: string;
  latest: {
    status: string;
    observation?: { value: number; checkedAt?: string };
    previous?: { value: number };
  } | null;
};

export type PriceWatchSummary = {
  total: number;
  changed: number;
  unchanged: number;
  latestDeltaPct: number | null;
  latestOfferLabel: string | null;
};

export type SourceHealthSummary = {
  ok: number;
  total: number;
  stale: number;
};

export type WhatChangedSummary = {
  newItems24h: number;
  newAds24h: number;
  viewsPerDay: number;
  sourceHealth: SourceHealthSummary;
};

export type WorldPulseItem = {
  id: string;
  title: string;
  url: string;
  source: "google_trends" | "wikipedia";
  badge: string;
  publishedAt: string;
};

/**
 * Per-source health for one World Pulse check.
 *
 * - `state` describes only the latest check: "ok" (successful, nonempty),
 *   "empty" (successful, zero items), or "failed" (timeout or collector
 *   error, even when partial items came back with the error).
 * - `checkedAt` is when that latest check finished, success or failure.
 * - `lastSuccessfulAt` is the `checkedAt` of the most recent successful
 *   check (including a successful empty one); null until the first success.
 * - `lastKnownPublishedAt` is the newest publication timestamp seen in
 *   successful check data; null until a successful check returns an item
 *   with a valid publication time. It is never derived from scrape or
 *   `created_at` times and never moves backwards.
 */
export type WorldPulseSourceHealth = {
  state: "ok" | "empty" | "failed";
  checkedAt: string;
  lastSuccessfulAt: string | null;
  lastKnownPublishedAt: string | null;
  count: number;
  errors: string[];
};

export type WorldPulseSnapshot = {
  fetchedAt: string;
  trends: WorldPulseItem[];
  wiki: WorldPulseItem[];
  errors: string[];
  // Always populated by getWorldPulse; optional so older caller-side
  // fallback literals keep satisfying this type.
  sourceHealth?: Record<WorldPulseItem["source"], WorldPulseSourceHealth>;
};

/** UTC schedules matching apps/web/vercel.json crons (once-daily slots, Hobby-plan safe). */
const SCHEDULE_SLOTS: Array<{
  hourUtc: number;
  minuteUtc: number;
  kind: NextScanInfo["kind"];
  labelTh: string;
  labelEn: string;
}> = [
  {
    hourUtc: 2,
    minuteUtc: 0,
    kind: "price_watch",
    labelTh: "รอบเช็กราคาคู่แข่ง",
    labelEn: "Competitor price check",
  },
  {
    hourUtc: 4,
    minuteUtc: 0,
    kind: "price_watch",
    labelTh: "รอบตรวจราคาคู่แข่งซ้ำ",
    labelEn: "Price check retry",
  },
  {
    hourUtc: 6,
    minuteUtc: 0,
    kind: "pulse",
    labelTh: "รอบดึงเทรนด์ฟรีกลางวัน",
    labelEn: "Midday free trend pulse",
  },
  {
    hourUtc: 22,
    minuteUtc: 30,
    kind: "daily_monitor",
    labelTh: "รอบสแกนตลาดประจำวัน",
    labelEn: "Daily market scan",
  },
  {
    hourUtc: 23,
    minuteUtc: 0,
    kind: "daily_brief",
    labelTh: "รอบสรุปข่าวประจำวัน",
    labelEn: "Daily brief",
  },
];

export function computeNextScheduledScan(nowMs = Date.now()): NextScanInfo {
  const now = new Date(nowMs);
  const baseYear = now.getUTCFullYear();
  const baseMonth = now.getUTCMonth();
  const baseDay = now.getUTCDate();

  let best: { ms: number; slot: (typeof SCHEDULE_SLOTS)[number] } | null = null;
  for (const dayOffset of [0, 1]) {
    for (const slot of SCHEDULE_SLOTS) {
      const candidateMs = Date.UTC(
        baseYear,
        baseMonth,
        baseDay + dayOffset,
        slot.hourUtc,
        slot.minuteUtc,
        0,
        0,
      );
      if (candidateMs <= nowMs + 10_000) continue;
      if (!best || candidateMs < best.ms) {
        best = { ms: candidateMs, slot };
      }
    }
  }

  const chosen = best ?? {
    ms: nowMs + 6 * 60 * MINUTE_MS,
    slot: SCHEDULE_SLOTS[0],
  };

  return {
    kind: chosen.slot.kind,
    labelTh: chosen.slot.labelTh,
    labelEn: chosen.slot.labelEn,
    nextAtIso: new Date(chosen.ms).toISOString(),
    minutesUntil: Math.max(1, Math.round((chosen.ms - nowMs) / MINUTE_MS)),
  };
}

export function formatCountdown(minutesUntil: number, lang: "th" | "en"): string {
  const mins = Math.max(1, Math.round(minutesUntil));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === "th") {
    if (hours === 0) return `${rem} น.`;
    return rem === 0 ? `${hours} ชม.` : `${hours} ชม. ${rem} น.`;
  }
  if (hours === 0) return `${rem}m`;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
}

/**
 * Compare current top terms against the previous equal-length window.
 * Returns an empty map when no previous terms exist so initial scans are not all tagged "NEW".
 */
export function computeRisingTerms(
  currentTerms: [string, number][],
  previousTerms: [string, number][],
): Record<string, TermMomentum> {
  if (previousTerms.length === 0) return {};
  const prevMap = new Map<string, number>();
  for (const [word, count] of previousTerms) {
    prevMap.set(word.toLowerCase(), count);
  }
  const result: Record<string, TermMomentum> = {};
  for (const [word, count] of currentTerms) {
    const key = word.toLowerCase();
    const prev = prevMap.get(key) ?? 0;
    if (prev === 0) {
      result[key] = { deltaPct: null, isNew: count > 0 };
    } else {
      const pct = Math.round(((count - prev) / prev) * 100);
      result[key] = { deltaPct: pct, isNew: false };
    }
  }
  return result;
}

/**
 * Healthy means the latest run succeeded with a valid timestamp that is neither stale
 * nor in the future. A fresh successful zero-result run still counts as healthy;
 * stale history stays visible through the separate stale count.
 */
export function summarizeSourceHealth(
  statuses: Record<string, SourceStatus>,
  nowMs = Date.now(),
): SourceHealthSummary {
  const entries = Object.values(statuses);
  let ok = 0;
  let stale = 0;
  for (const status of entries) {
    const h = sourceHealth(status, nowMs);
    const atMs = Date.parse(status?.at ?? "");
    const freshValidAt = Number.isFinite(atMs) && atMs <= nowMs && !h.stale;
    if (status?.ok === true && freshValidAt) ok += 1;
    if (h.stale) stale += 1;
  }
  return { ok, total: entries.length, stale };
}

export function computePriceWatchSummary(
  targets: PriceWatchTargetLike[] | null | undefined,
): PriceWatchSummary {
  const list = targets ?? [];
  let changed = 0;
  let unchanged = 0;
  let latestDeltaPct: number | null = null;
  let latestOfferLabel: string | null = null;
  // The newest valid checkedAt wins among changed targets, regardless of
  // target order. Equal times keep the first candidate; an invalid or
  // missing time never outranks a valid one. A lone changed target is kept
  // even when untimed, but with several changed targets and no valid time
  // there is no defensible selection, so both delta and label stay empty.
  let firstChanged: { offerLabel: string; cur: unknown; prev: unknown } | null = null;
  let newestValid: {
    offerLabel: string;
    cur: unknown;
    prev: unknown;
    checkedMs: number;
  } | null = null;

  for (const target of list) {
    if (target.latest?.status === "changed") {
      changed += 1;
      const cur = target.latest.observation?.value;
      const prev = target.latest.previous?.value;
      if (firstChanged === null) {
        firstChanged = { offerLabel: target.offerLabel, cur, prev };
      }
      const checkedAt = target.latest.observation?.checkedAt;
      const checkedMs = typeof checkedAt === "string" ? Date.parse(checkedAt) : NaN;
      if (
        Number.isFinite(checkedMs) &&
        (newestValid === null || checkedMs > newestValid.checkedMs)
      ) {
        newestValid = { offerLabel: target.offerLabel, cur, prev, checkedMs };
      }
    } else if (target.latest?.status === "unchanged") {
      // The backend assigns "unchanged" only after comparing with a previous
      // price, so the previous row does not need to stay loaded here. Require
      // a finite observed price (zero is a real price); every other latest
      // status — baseline, running, failed, unsupported, ambiguous, missing,
      // or malformed — stays incomparable and must not count as unchanged.
      const value = target.latest.observation?.value;
      if (typeof value === "number" && Number.isFinite(value)) unchanged += 1;
    }
  }

  const selected = newestValid ?? (changed === 1 ? firstChanged : null);
  if (selected !== null) {
    latestOfferLabel = selected.offerLabel;
    const { cur, prev } = selected;
    if (
      typeof cur === "number" &&
      typeof prev === "number" &&
      Number.isFinite(cur) &&
      Number.isFinite(prev) &&
      prev > 0
    ) {
      const rawPct = ((cur - prev) / prev) * 100;
      if (Number.isFinite(rawPct)) {
        const roundedPct = Math.round(rawPct);
        if (Number.isFinite(roundedPct)) latestDeltaPct = roundedPct;
      }
    }
  }

  return {
    total: list.length,
    changed,
    unchanged,
    latestDeltaPct,
    latestOfferLabel,
  };
}

/**
 * Complete bilingual label read by the Overview Price Watch chip. Changed
 * targets keep the existing totals and signed delta. With no verified
 * changes, only the verified-unchanged count may be called steady; the rest
 * are reported as not yet comparable instead of being folded into "steady".
 */
export function formatPriceWatchChipLabel(
  summary: Pick<PriceWatchSummary, "total" | "changed" | "unchanged" | "latestDeltaPct">,
  lang: "th" | "en",
): string {
  const th = lang === "th";
  const { total, changed } = summary;
  if (total <= 0) return "";

  if (changed > 0) {
    const deltaPct = summary.latestDeltaPct;
    const delta =
      deltaPct !== null && Number.isFinite(deltaPct)
        ? ` (${deltaPct > 0 ? "+" : ""}${deltaPct}%)`
        : "";
    return th
      ? `ราคาคู่แข่งขยับ ${changed}/${total}${delta}`
      : `Price moves ${changed}/${total}${delta}`;
  }

  const verifiedUnchanged = Number.isFinite(summary.unchanged) ? summary.unchanged : 0;
  const incomparable = Math.max(0, total - verifiedUnchanged);

  if (incomparable === 0) {
    return th ? `เฝ้าราคา ${total} หน้า · คงที่` : `Price watch ${total} · steady`;
  }
  if (verifiedUnchanged <= 0) {
    return th
      ? `เฝ้าราคา ${total} หน้า · ยังเทียบราคาไม่ได้`
      : `Price watch ${total} · Prices not yet comparable`;
  }
  return th
    ? `คงที่ ${verifiedUnchanged} · ยังเทียบราคาไม่ได้ ${incomparable}`
    : `${verifiedUnchanged} steady · ${incomparable} not yet comparable`;
}

export function computeWhatChanged(
  items: Item[],
  statuses: Record<string, SourceStatus>,
  nowMs = Date.now(),
): WhatChangedSummary {
  const cutoff24h = nowMs - DAY_MS;
  let newItems24h = 0;
  let newAds24h = 0;
  let totalViews = 0;
  let oldestPubMs = Number.POSITIVE_INFINITY;
  let newestPubMs = 0;

  for (const item of items) {
    const savedMs = Date.parse(item.created_at || item.published || "");
    if (Number.isFinite(savedMs) && savedMs >= cutoff24h) {
      newItems24h += 1;
      if (item.source === "fbads" || item.source === "ttads") {
        newAds24h += 1;
      }
    }
    const views = Number(item.views) || 0;
    if (views > 0) {
      totalViews += views;
      const pubMs = Date.parse(item.published || item.created_at || "");
      if (Number.isFinite(pubMs)) {
        if (pubMs < oldestPubMs) oldestPubMs = pubMs;
        if (pubMs > newestPubMs) newestPubMs = pubMs;
      }
    }
  }

  const spanDays =
    Number.isFinite(oldestPubMs) && newestPubMs > oldestPubMs
      ? Math.min(365, Math.round((newestPubMs - oldestPubMs) / DAY_MS))
      : 0;

  return {
    newItems24h,
    newAds24h,
    viewsPerDay: totalViews > 0 && spanDays >= 2 ? Math.round(totalViews / spanDays) : 0,
    sourceHealth: summarizeSourceHealth(statuses, nowMs),
  };
}
