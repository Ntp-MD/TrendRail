"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Clock, Radio, RefreshCw, Tag } from "lucide-react";

import {
  formatCountdown,
  type NextScanInfo,
  type PriceWatchSummary,
  type SourceHealthSummary,
} from "@/lib/data/overview-pulse-core";
import type { Lang } from "@/lib/i18n";

type ActiveJobBrief = {
  id: number;
  status: string;
  keyword?: string;
  payload?: { q?: string; keyword?: string } | null;
} | null;

type PulseApiResponse = {
  checkedAt?: string;
  latestAt?: string | null;
  totalItems?: number;
  activeJob?: ActiveJobBrief;
  sourceHealth?: SourceHealthSummary;
  nextScan?: NextScanInfo;
};

export type OverviewPulseBarProps = {
  lang: Lang;
  initialLatestAt: string | null;
  initialTotalItems: number;
  initialNewItems24h: number;
  initialNewAds24h: number;
  initialSourceHealth: SourceHealthSummary;
  initialPriceWatch: PriceWatchSummary;
  initialNextScan: NextScanInfo;
  initialActiveJob: ActiveJobBrief;
  itemsHref: string;
};

const POLL_INTERVAL_MS = 60_000;

export function OverviewPulseBar({
  lang,
  initialLatestAt,
  initialTotalItems,
  initialNewItems24h,
  initialNewAds24h,
  initialSourceHealth,
  initialPriceWatch,
  initialNextScan,
  initialActiveJob,
  itemsHref,
}: OverviewPulseBarProps) {
  const th = lang === "th";
  const router = useRouter();
  const [activeJob, setActiveJob] = useState<ActiveJobBrief>(initialActiveJob);
  const [sourceHealth, setSourceHealth] = useState<SourceHealthSummary>(initialSourceHealth);
  const [nextScan, setNextScan] = useState<NextScanInfo>(initialNextScan);
  const [minutesLeft, setMinutesLeft] = useState<number>(initialNextScan.minutesUntil);
  const [freshDelta, setFreshDelta] = useState<number>(0);
  const [hasNewerTimestamp, setHasNewerTimestamp] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);
  const [justChecked, setJustChecked] = useState<boolean>(false);
  const lastCheckAtRef = useRef<number>(Date.now());
  const baselineTotalRef = useRef<number>(initialTotalItems);
  const baselineLatestRef = useRef<string | null>(initialLatestAt);

  useEffect(() => {
    baselineTotalRef.current = initialTotalItems;
    baselineLatestRef.current = initialLatestAt;
    setFreshDelta(0);
    setHasNewerTimestamp(false);
  }, [initialTotalItems, initialLatestAt]);

  useEffect(() => {
    const tick = () => {
      const targetMs = Date.parse(nextScan.nextAtIso);
      if (!Number.isFinite(targetMs)) return;
      const diffMins = Math.max(1, Math.round((targetMs - Date.now()) / 60_000));
      setMinutesLeft(diffMins);
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [nextScan.nextAtIso]);

  const pollPulse = useCallback(async (manual = false) => {
    if (manual) setChecking(true);
    try {
      const res = await fetch("/api/overview/pulse", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as PulseApiResponse;
      lastCheckAtRef.current = Date.now();
      if (data.activeJob !== undefined) setActiveJob(data.activeJob ?? null);
      if (data.sourceHealth) setSourceHealth(data.sourceHealth);
      if (data.nextScan) {
        setNextScan(data.nextScan);
        setMinutesLeft(data.nextScan.minutesUntil);
      }

      const incomingTotal = typeof data.totalItems === "number" ? data.totalItems : baselineTotalRef.current;
      const delta = Math.max(0, incomingTotal - baselineTotalRef.current);
      const prevMs = baselineLatestRef.current ? Date.parse(baselineLatestRef.current) : 0;
      const nextMs = data.latestAt ? Date.parse(data.latestAt) : 0;
      const newer = Number.isFinite(nextMs) && nextMs > prevMs;

      if (delta > 0) setFreshDelta(delta);
      if (newer) setHasNewerTimestamp(true);
      if (manual && delta === 0 && !newer) {
        setJustChecked(true);
        window.setTimeout(() => setJustChecked(false), 2500);
      }
    } catch {
      // Fail silently on transient network glitches; next poll retries automatically.
    } finally {
      if (manual) setChecking(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollPulse(false);
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheckAtRef.current >= 45_000) {
        void pollPulse(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pollPulse]);

  const isRunning = activeJob?.status === "running" || activeJob?.status === "queued";
  const activeKeyword =
    activeJob?.keyword ?? activeJob?.payload?.q ?? activeJob?.payload?.keyword ?? "";
  const hasUpdates = freshDelta > 0 || hasNewerTimestamp;
  const countdownText = formatCountdown(minutesLeft, lang);

  const recentItemsHref = `${itemsHref}${itemsHref.includes("?") ? "&" : "?"}sort=created_at&dir=desc`;

  return (
    <section
      className="bento-pulse-bar"
      aria-label={th ? "สถานะการอัปเดตสดของระบบ" : "Live workspace pulse"}
    >
      <div className="bento-pulse-group">
        {isRunning ? (
          <Link href="/live/monitor" className="bento-pulse-chip is-active">
            <span className="bento-pulse-beacon is-running" aria-hidden="true" />
            <span>
              {th
                ? `กำลังเก็บข้อมูล${activeKeyword ? `: ${activeKeyword}` : "…"}`
                : `Collecting${activeKeyword ? `: ${activeKeyword}` : "…"}`}
            </span>
          </Link>
        ) : (
          <span className="bento-pulse-chip is-live">
            <span className="bento-pulse-beacon" aria-hidden="true" />
            <span>{th ? "ติดตามสด" : "Live pulse"}</span>
          </span>
        )}

        <span
          className="bento-pulse-chip"
          title={th ? nextScan.labelTh : nextScan.labelEn}
        >
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            {th ? `รอบถัดไปใน ${countdownText}` : `Next scan in ${countdownText}`}
          </span>
        </span>

        <Link href={recentItemsHref} className="bento-pulse-chip is-link">
          <Activity className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            {th
              ? `24 ชม.: +${initialNewItems24h} สัญญาณ`
              : `24h: +${initialNewItems24h} signals`}
          </span>
        </Link>

        {sourceHealth.total > 0 ? (
          <Link href="/live/sources" className="bento-pulse-chip is-link">
            <Radio className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {th
                ? `แหล่งข่าว ${sourceHealth.ok}/${sourceHealth.total} พร้อม`
                : `Sources ${sourceHealth.ok}/${sourceHealth.total} ok`}
            </span>
          </Link>
        ) : null}

        {initialPriceWatch.total > 0 ? (
          <Link
            href="/live/monitor"
            className={`bento-pulse-chip is-link${initialPriceWatch.changed > 0 ? " is-changed" : ""}`}
          >
            <Tag className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {initialPriceWatch.changed > 0
                ? th
                  ? `ราคาคู่แข่งขยับ ${initialPriceWatch.changed}/${initialPriceWatch.total}${
                      initialPriceWatch.latestDeltaPct !== null
                        ? ` (${initialPriceWatch.latestDeltaPct > 0 ? "+" : ""}${initialPriceWatch.latestDeltaPct}%)`
                        : ""
                    }`
                  : `Price moves ${initialPriceWatch.changed}/${initialPriceWatch.total}${
                      initialPriceWatch.latestDeltaPct !== null
                        ? ` (${initialPriceWatch.latestDeltaPct > 0 ? "+" : ""}${initialPriceWatch.latestDeltaPct}%)`
                        : ""
                    }`
                : th
                  ? `เฝ้าราคา ${initialPriceWatch.total} หน้า · คงที่`
                  : `Price watch ${initialPriceWatch.total} · steady`}
            </span>
          </Link>
        ) : null}

        {initialNewAds24h > 0 ? (
          <Link href="/live/ads" className="bento-pulse-chip is-link">
            <span className="tabular-nums">
              {th ? `โฆษณาใหม่ +${initialNewAds24h}` : `New ads +${initialNewAds24h}`}
            </span>
          </Link>
        ) : null}
      </div>

      <div className="bento-pulse-actions">
        {hasUpdates ? (
          <button
            type="button"
            className="bento-pulse-update-btn"
            onClick={() => {
              setFreshDelta(0);
              setHasNewerTimestamp(false);
              router.refresh();
            }}
          >
            <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {freshDelta > 0
                ? th
                  ? `มี +${freshDelta} สัญญาณใหม่ · อัปเดต`
                  : `+${freshDelta} new signals · Refresh`
                : th
                  ? "มีข้อมูลใหม่ · อัปเดต"
                  : "New updates · Refresh"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="bento-pulse-check-btn"
            disabled={checking}
            aria-label={th ? "เช็กสัญญาณล่าสุดตอนนี้" : "Check for latest signals now"}
            onClick={() => void pollPulse(true)}
          >
            <RefreshCw
              className={`size-3.5 shrink-0${checking ? " animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>
              {checking
                ? th
                  ? "กำลังเช็ก…"
                  : "Checking…"
                : justChecked
                  ? th
                    ? "ล่าสุดแล้ว"
                    : "Up to date"
                  : th
                    ? "เช็กสด"
                    : "Check now"}
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
