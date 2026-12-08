"use client";

import { Activity, Radio, RefreshCw, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { PriceWatchSummary, SourceHealthSummary } from "@/lib/data/overview-pulse-core";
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
  newItems24h?: number;
  newAds24h?: number;
  activeJob?: ActiveJobBrief;
  sourceHealth?: SourceHealthSummary;
};

export type OverviewPulseBarProps = {
  lang: Lang;
  workspaceId: string | null;
  /** Workspace-wide latest saved timestamp; undefined when the initial read failed. */
  initialLatestAt?: string | null;
  initialSourceHealth: SourceHealthSummary;
  initialPriceWatch: PriceWatchSummary;
  initialActiveJob: ActiveJobBrief;
  itemsHref: string;
};

const POLL_INTERVAL_MS = 60_000;

type LatestBaseline = {
  at: string | null | undefined;
  verified: boolean;
};

function readCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function parseLatest(value: string | null): number | null {
  if (value === null) return 0;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms > Date.now()) return null;
  return ms;
}

function readBaseline(value: string | null | undefined): LatestBaseline {
  if (value === undefined) return { at: undefined, verified: false };
  return parseLatest(value) === null
    ? { at: undefined, verified: false }
    : { at: value, verified: true };
}

function countLabel(count: number | null, lang: Lang, kind: "signals" | "ads"): string {
  const th = lang === "th";
  if (count === null) {
    if (kind === "signals") return th ? "24 ชม.: ไม่ทราบจำนวน" : "24h: unknown";
    return th ? "โฆษณาใหม่ ไม่ทราบจำนวน" : "New ads unknown";
  }
  if (kind === "signals") return th ? `24 ชม.: +${count} สัญญาณ` : `24h: +${count} signals`;
  return th ? `โฆษณาใหม่ +${count}` : `New ads +${count}`;
}

export function OverviewPulseBar({
  lang,
  workspaceId,
  initialLatestAt,
  initialSourceHealth,
  initialPriceWatch,
  initialActiveJob,
  itemsHref,
}: OverviewPulseBarProps) {
  const th = lang === "th";
  const router = useRouter();
  const workspaceKey = workspaceId ?? "";
  const [activeJob, setActiveJob] = useState<ActiveJobBrief>(initialActiveJob);
  const [sourceHealth, setSourceHealth] = useState<SourceHealthSummary>(initialSourceHealth);
  const [newItems24h, setNewItems24h] = useState<number | null>(null);
  const [newAds24h, setNewAds24h] = useState<number | null>(null);
  const [hasNewerTimestamp, setHasNewerTimestamp] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);
  const [justChecked, setJustChecked] = useState<boolean>(false);
  const lastCheckAtRef = useRef<number>(Date.now());
  const baselineRef = useRef<LatestBaseline>(readBaseline(initialLatestAt));
  const workspaceKeyRef = useRef<string>(workspaceKey);
  const requestSeqRef = useRef<number>(0);
  const appliedSeqRef = useRef<number>(0);
  const manualRequestRef = useRef<number>(0);
  const justCheckedTimerRef = useRef<number | null>(null);

  const clearJustCheckedTimer = useCallback(() => {
    if (justCheckedTimerRef.current !== null) {
      window.clearTimeout(justCheckedTimerRef.current);
      justCheckedTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    baselineRef.current = readBaseline(initialLatestAt);
    setHasNewerTimestamp(false);
    setJustChecked(false);
  }, [initialLatestAt]);

  const pollPulse = useCallback(
    async (manual = false) => {
      const expectedWorkspaceId = workspaceKeyRef.current;
      if (!expectedWorkspaceId) return;
      const requestId = ++requestSeqRef.current;
      const isStale = () =>
        expectedWorkspaceId !== workspaceKeyRef.current || requestId <= appliedSeqRef.current;

      if (manual) {
        manualRequestRef.current = requestId;
        clearJustCheckedTimer();
        setChecking(true);
        setJustChecked(false);
      }

      try {
        const res = await fetch(
          `/api/overview/pulse?workspaceId=${encodeURIComponent(expectedWorkspaceId)}`,
          { cache: "no-store" },
        );
        if (isStale()) return;
        if (!res.ok) {
          appliedSeqRef.current = requestId;
          clearJustCheckedTimer();
          setJustChecked(false);
          setNewItems24h(null);
          setNewAds24h(null);
          return;
        }

        const data = (await res.json()) as PulseApiResponse;
        if (isStale()) return;
        appliedSeqRef.current = requestId;
        lastCheckAtRef.current = Date.now();

        setNewItems24h(readCount(data.newItems24h));
        setNewAds24h(readCount(data.newAds24h));
        if (data.activeJob !== undefined) setActiveJob(data.activeJob ?? null);
        if (data.sourceHealth) setSourceHealth(data.sourceHealth);

        let latestVerified = false;
        let newer = false;
        if (data.latestAt !== undefined) {
          const nextMs = parseLatest(data.latestAt);
          if (nextMs !== null) {
            const baseline = baselineRef.current;
            if (!baseline.verified) {
              baselineRef.current = { at: data.latestAt, verified: true };
            } else {
              const previousMs = baseline.at === undefined ? null : parseLatest(baseline.at);
              if (previousMs !== null && nextMs >= previousMs) {
                latestVerified = true;
                if (nextMs > previousMs) {
                  newer = true;
                  setHasNewerTimestamp(true);
                }
              }
            }
          }
        }

        if (!latestVerified) {
          clearJustCheckedTimer();
          setJustChecked(false);
        }

        if (manual && latestVerified && !newer) {
          setJustChecked(true);
          clearJustCheckedTimer();
          justCheckedTimerRef.current = window.setTimeout(() => {
            justCheckedTimerRef.current = null;
            setJustChecked(false);
          }, 2500);
        }
      } catch {
        if (!isStale()) {
          appliedSeqRef.current = requestId;
          clearJustCheckedTimer();
          setJustChecked(false);
          setNewItems24h(null);
          setNewAds24h(null);
        }
      } finally {
        if (manual && manualRequestRef.current === requestId) setChecking(false);
      }
    },
    [clearJustCheckedTimer],
  );

  useEffect(() => {
    if (workspaceKeyRef.current === workspaceKey) return;
    workspaceKeyRef.current = workspaceKey;
    requestSeqRef.current += 1;
    appliedSeqRef.current = requestSeqRef.current;
    manualRequestRef.current = 0;
    clearJustCheckedTimer();
    baselineRef.current = readBaseline(initialLatestAt);
    lastCheckAtRef.current = Date.now();
    setActiveJob(initialActiveJob);
    setSourceHealth(initialSourceHealth);
    setNewItems24h(null);
    setNewAds24h(null);
    setHasNewerTimestamp(false);
    setChecking(false);
    setJustChecked(false);
  }, [workspaceKey, initialLatestAt, initialActiveJob, initialSourceHealth, clearJustCheckedTimer]);

  useEffect(() => {
    if (!workspaceId) return;
    void pollPulse(false);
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
      clearJustCheckedTimer();
    };
  }, [workspaceId, pollPulse, clearJustCheckedTimer]);

  const isRunning = activeJob?.status === "running" || activeJob?.status === "queued";
  const activeKeyword =
    activeJob?.keyword ?? activeJob?.payload?.q ?? activeJob?.payload?.keyword ?? "";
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

        <Link href={recentItemsHref} className="bento-pulse-chip is-link">
          <Activity className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{countLabel(newItems24h, lang, "signals")}</span>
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

        <Link href="/live/ads" className="bento-pulse-chip is-link">
          <span className="tabular-nums">{countLabel(newAds24h, lang, "ads")}</span>
        </Link>
      </div>

      <div className="bento-pulse-actions">
        {hasNewerTimestamp ? (
          <button
            type="button"
            className="bento-pulse-update-btn"
            onClick={() => {
              setHasNewerTimestamp(false);
              router.refresh();
            }}
          >
            <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{th ? "มีข้อมูลใหม่ · อัปเดต" : "New updates · Refresh"}</span>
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
