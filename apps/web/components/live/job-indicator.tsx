"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { cancelActiveJob } from "@/app/live/(shell)/settings/actions";
import { useLang, useT } from "@/components/i18n/language-provider";
import { useJobProgress } from "@/components/live/use-job-progress";
import { Spinner, SubmitButton } from "@/components/submit-button";
import { canCancel, type FeedbackJob, jobHref, jobStatusLabel, jobToast } from "@/lib/job-feedback";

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
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const progress = job.total > 0 ? ` ${job.progress}/${job.total}` : "";
  const waitingForWorker = job.status === "queued" && workerOnline === false;
  const collecting = job.status === "running" && job.total <= 0;
  const label = preview
    ? t("คิวตัวอย่าง")
    : waitingForWorker
      ? t("รอ worker")
      : jobStatusLabel(job.status, lang);
  const requiredWorker =
    job.kind === "collect"
      ? t("งานนี้ต้องใช้ Python collector worker บนเครื่องเจ้าของ")
      : t("งานนี้ต้องใช้ Node worker และ Python API บนเครื่องเจ้าของ");
  const workerHint = workerOnline ? t("มีสัญญาณจาก worker งานยังรอคิว") : t("ยังไม่มีสัญญาณล่าสุดจาก worker");
  return (
    <div className="job-indicator" ref={rootRef}>
      <button
        ref={triggerRef}
        className="job-chip"
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        {collecting ? (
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
      <div className="job-panel" id={panelId} hidden={!open}>
        <strong>
          {t("งาน")} #{job.id}
        </strong>
        {preview ? <p>{t("สถานะจำลองสำหรับดูหน้าตาคิว การค้นหาจริงทำงานในโหมด Prod")}</p> : null}
        {job.status === "queued" && workerOnline !== null ? (
          <p>
            {workerHint} {requiredWorker}
          </p>
        ) : null}
        {collecting && job.kind !== "collect" ? (
          <p>{t("กำลังประมวลผลบนเครื่องเจ้าของ ระบบจะแจ้งเมื่อได้รับผล")}</p>
        ) : null}
        {job.error ? <p>{job.error}</p> : null}
        <div className="job-panel-actions">
          <Link href={JOBS_HREF} onClick={() => setOpen(false)}>
            {t("งานเก็บข้อมูล")}
          </Link>
          {allowCancel && canCancel(job) ? (
            <form action={cancelActiveJob}>
              <input type="hidden" name="id" value={job.id} />
              <SubmitButton className="btn btn-ghost">{t("ยกเลิก")}</SubmitButton>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
