"use client";

import { useEffect, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

const DISMISS_KEY = "trendrail-worker-log:v1";

type WorkerRow = {
  id: number;
  name: string;
  lastSeen: string | null;
  online: boolean;
};

type WorkerLogProps = {
  workers: WorkerRow[];
  online: boolean;
  progress: {
    lastJobId: number | null;
    lastJobStatus: string | null;
    lastJobAt: string | null;
  };
};

/** Floating worker log. Reuses the job overlay's visual system but anchors bottom-left. */
export function WorkerLogOverlay({ workers, online, progress }: WorkerLogProps) {
  const t = useT();
  const [dismissed, setDismissed] = useState(false);
  // Time labels use the viewer's timezone for the first time after mount; rendering
  // them during SSR used the server timezone and caused a hydration text mismatch.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      if (window.localStorage.getItem(DISMISS_KEY)) setDismissed(true);
    } catch {
      // Storage blocked: keep the log visible.
    }
  }, []);

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage blocked: hide for this session only.
    }
    setDismissed(true);
  }

  const seenLabel = (value: string | null): string | null => {
    if (!mounted || !value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  };

  if (dismissed) return null;

  return (
    <div className="job-overlay worker-log" role="status" aria-live="polite">
      <div className="job-overlay-head">
        <span className="job-overlay-mark" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        </span>
        <span className="job-overlay-title">
          <strong>{t("บันทึก worker")}</strong>
          <small>{t("สถานะ worker")}</small>
        </span>
        <button className="job-overlay-close" type="button" onClick={dismiss} aria-label={t("ปิด")}>
          ✕
        </button>
      </div>
      {workers.length === 0 ? (
        <p className="job-overlay-hint">{t("ไม่มี worker")}</p>
      ) : (
        workers.map((worker) => (
          <p className="job-overlay-hint" key={worker.id}>
            {worker.name}: {t(worker.online ? "ออนไลน์" : "ออฟไลน์")}
            {seenLabel(worker.lastSeen)
              ? ` · ${t("เช็กครั้งล่าสุด")} ${seenLabel(worker.lastSeen)}`
              : ""}
          </p>
        ))
      )}
      <p className="job-overlay-hint">
        {t("งานล่าสุดที่ worker รับไป")}:{" "}
        {progress.lastJobId === null
          ? t("ยังไม่มีงานที่ worker รับไป")
          : `#${progress.lastJobId} · ${progress.lastJobStatus}${
              seenLabel(progress.lastJobAt) ? ` · ${seenLabel(progress.lastJobAt)}` : ""
            }`}
      </p>
      {!online ? (
        <p className="job-overlay-hint">
          {t("ไม่มี worker")} — {t("งานนี้รันไม่ได้เพราะไม่มี worker")}
        </p>
      ) : null}
    </div>
  );
}
