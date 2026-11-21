"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cancelActiveJob, discardJob } from "@/app/live/(shell)/settings/actions";
import { useLang, useT } from "@/components/i18n/language-provider";
import { useJobProgress } from "@/components/live/use-job-progress";
import { Spinner, SubmitButton } from "@/components/submit-button";
import { trTemplate } from "@/lib/i18n";
import {
  canCancel,
  canDiscard,
  type FeedbackJob,
  jobHref,
  jobStatusLabel,
  jobToast,
} from "@/lib/job-feedback";

const JOBS_HREF = "/live/settings?section=jobs";

export function JobIndicator({ allowCancel }: { allowCancel: boolean }) {
  const lang = useLang();
  const t = useT();
  const { job, workerOnline, pending, completedJob, authBlocked, retry } = useJobProgress();
  const [dismissedId, setDismissedId] = useState<number | null>(null);

  useEffect(() => {
    if (!completedJob) return;
    const timer = setTimeout(() => setDismissedId(completedJob.id), 8_000);
    return () => clearTimeout(timer);
  }, [completedJob]);

  return (
    <>
      {authBlocked ? (
        <button className="job-chip" type="button" onClick={retry}>
          {t("ลองตรวจสถานะคิวอีกครั้ง")}
        </button>
      ) : job ? (
        <JobStatusMenu
          key={job.id}
          job={job}
          workerOnline={workerOnline}
          allowCancel={allowCancel}
        />
      ) : pending ? (
        <span className="job-chip" role="status">
          {t("กำลังตรวจสถานะคิว…")}
        </span>
      ) : null}
      {completedJob && completedJob.id !== dismissedId ? (
        <div className="job-toast">
          <span role="status">{jobToast(completedJob, lang)}</span>
          <Link href={completedJob.kind === "collect" ? JOBS_HREF : jobHref(completedJob)}>
            {t(completedJob.kind === "collect" ? "งานเก็บข้อมูล" : "ดูผลลัพธ์")}
          </Link>
          <button
            type="button"
            onClick={() => setDismissedId(completedJob.id)}
            aria-label={t("ปิด")}
          >
            ✕
          </button>
        </div>
      ) : null}
    </>
  );
}

function formatEta(seconds: number, lang: "en" | "th"): string {
  if (seconds < 60) {
    const value = Math.max(1, Math.ceil(seconds));
    return lang === "th" ? `${value} วินาที` : `${value}s`;
  }
  const value = Math.ceil(seconds / 60);
  return lang === "th" ? `${value} นาที` : `${value} min`;
}

/** Also rendered with fixed fixture data in mockup, without starting a poller. */
export function JobStatusMenu({
  job,
  workerOnline,
  allowCancel,
  preview = false,
}: {
  job: FeedbackJob;
  workerOnline: boolean | null;
  allowCancel: boolean;
  preview?: boolean;
}) {
  const lang = useLang();
  const t = useT();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const progress = job.total > 0 ? ` ${job.progress}/${job.total}` : "";
  const waitingForDevice = job.status === "queued" && job.execution_target === "device";
  const waitingForWorker = job.status === "queued" && workerOnline === false;
  const label = preview
    ? t("คิวตัวอย่าง")
    : waitingForDevice
      ? t("รออุปกรณ์")
      : waitingForWorker
        ? t("รอ worker")
        : jobStatusLabel(job.status, lang);

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape is scoped to this disclosure subtree */}
      <div
        className="job-indicator"
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            setOpen(false);
            triggerRef.current?.focus();
          }
        }}
      >
        <button
          ref={triggerRef}
          className="job-chip"
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          {job.status === "running" ? (
            <Spinner />
          ) : (
            <span className="job-chip-dot" data-status={job.status} aria-hidden="true" />
          )}
          <span aria-live="polite">
            {label}
            {progress}
          </span>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="m5 8 5 5 5-5" />
          </svg>
        </button>
        {open ? (
          <JobProgressOverlay
            id={panelId}
            job={job}
            workerOnline={workerOnline}
            allowCancel={allowCancel}
            preview={preview}
            onClose={() => {
              setOpen(false);
              triggerRef.current?.focus();
            }}
          />
        ) : null}
      </div>
    </>
  );
}

/**
 * Floating, translucent queue panel. Percent comes from progress/total; the ETA is
 * derived from recent progress samples, so it says "estimating" until enough samples
 * exist instead of inventing a number. Mockup uses a labelled deterministic preview.
 */
function JobProgressOverlay({
  id,
  job,
  workerOnline,
  allowCancel,
  preview,
  onClose,
}: {
  id: string;
  job: FeedbackJob;
  workerOnline: boolean | null;
  allowCancel: boolean;
  preview: boolean;
  onClose: () => void;
}) {
  const lang = useLang();
  const t = useT();
  const [samples, setSamples] = useState<{ progress: number; at: number }[]>([]);
  const lastId = useRef(job.id);

  const shown = preview ? { ...job, status: "running", progress: 2, total: 4 } : job;

  useEffect(() => {
    if (lastId.current !== shown.id) {
      lastId.current = shown.id;
      setSamples([]);
    }
    if (preview || shown.total <= 0) return;
    setSamples((current) => [...current, { progress: shown.progress, at: Date.now() }].slice(-8));
  }, [preview, shown.id, shown.progress, shown.total]);

  const percent =
    shown.total > 0 ? Math.min(100, Math.round((shown.progress / shown.total) * 100)) : null;

  const etaSeconds = useMemo(() => {
    if (preview) return 60;
    if (percent === null || percent >= 100 || samples.length < 2) return null;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const elapsed = (last.at - first.at) / 1000;
    if (elapsed <= 0 || last.progress <= first.progress) return null;
    const rate = (last.progress - first.progress) / elapsed;
    const eta = Math.max(0, shown.total - shown.progress) / rate;
    return Number.isFinite(eta) ? eta : null;
  }, [percent, preview, samples, shown.progress, shown.total]);

  const waitingForDevice =
    !preview && shown.status === "queued" && shown.execution_target === "device";
  const waitingForWorker =
    !waitingForDevice && !preview && shown.status === "queued" && workerOnline === false;
  const statusLabel = preview
    ? t("คิวตัวอย่าง")
    : waitingForDevice
      ? t("รออุปกรณ์")
      : waitingForWorker
        ? t("รอ worker")
        : jobStatusLabel(shown.status, lang);
  const keyword = (shown.payload?.keyword ?? shown.payload?.q ?? "").trim();

  // The mockup has no worker; treat an unknown heartbeat as offline for the hint and
  // discard rule. `job` keeps its real status even though `shown` fakes progress.
  const workerOnlineShown = preview ? false : workerOnline === true;
  const noWorker = !workerOnlineShown;
  const showWorkerHint =
    !waitingForDevice &&
    (preview || workerOnline !== null) &&
    (noWorker || shown.status === "queued");
  // An unknown heartbeat cannot prove staleness; suppress Discard until the worker hint
  // can explain the state. The mockup preview is exempt because it has no worker at all.
  const discardable = (preview || workerOnline !== null) && canDiscard(job, workerOnlineShown);

  return (
    <div className="job-overlay" id={id} role="status" aria-live="polite">
      <div className="job-overlay-head">
        <span className="job-overlay-mark" aria-hidden="true">
          <Spinner />
        </span>
        <span className="job-overlay-title">
          <strong>{statusLabel}</strong>
          <small>{keyword || t("งานเก็บข้อมูล")}</small>
        </span>
        <button className="job-overlay-close" type="button" onClick={onClose} aria-label={t("ปิด")}>
          ✕
        </button>
      </div>
      <div
        className="job-overlay-bar"
        role="progressbar"
        aria-label={t("ความคืบหน้า")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        data-indeterminate={percent === null}
      >
        <span style={percent === null ? undefined : { width: `${percent}%` }} />
      </div>
      <div className="job-overlay-meta">
        <span>{percent === null ? t("ไม่สามารถประมาณเวลาได้") : `${percent}%`}</span>
        <span>
          {etaSeconds !== null
            ? trTemplate(lang, "เหลืออีก {time}", { time: formatEta(etaSeconds, lang) })
            : ""}
        </span>
      </div>
      {waitingForDevice ? (
        <p className="job-overlay-hint">
          {t("งานนี้จะเริ่มเมื่ออุปกรณ์ออนไลน์ — เปิดแอป TrendRail Agent ไว้")}
        </p>
      ) : null}
      {showWorkerHint ? (
        <p className="job-overlay-hint">
          {noWorker ? (
            <>
              {t("ไม่มี worker")} — {t("งานนี้รันไม่ได้เพราะไม่มี worker")}
            </>
          ) : (
            t("มีสัญญาณจาก worker งานยังรอคิว")
          )}{" "}
          {t(
            shown.kind === "collect"
              ? "งานนี้ต้องใช้ Python collector worker บนเครื่องเจ้าของ"
              : "งานนี้ต้องใช้ Node worker และ Python API บนเครื่องเจ้าของ",
          )}
        </p>
      ) : null}
      {shown.error ? <p className="job-overlay-error">{shown.error}</p> : null}
      <div className="job-overlay-actions">
        <Link href={JOBS_HREF} onClick={onClose}>
          {t("ดูงาน")}
        </Link>
        {allowCancel && canCancel(shown) ? (
          <form action={cancelActiveJob}>
            <input type="hidden" name="id" value={shown.id} />
            <SubmitButton className="btn btn-ghost">{t("ยกเลิก")}</SubmitButton>
          </form>
        ) : null}
        {discardable && (preview || allowCancel) ? (
          preview ? (
            <button className="btn btn-ghost" type="button" disabled>
              {t("ทิ้งงาน")}
            </button>
          ) : (
            <form action={discardJob}>
              <input type="hidden" name="id" value={shown.id} />
              <SubmitButton className="btn btn-ghost">{t("ทิ้งงาน")}</SubmitButton>
            </form>
          )
        ) : null}
      </div>
      {preview ? <p className="job-overlay-note">{t("คิวตัวอย่าง")}</p> : null}
    </div>
  );
}
