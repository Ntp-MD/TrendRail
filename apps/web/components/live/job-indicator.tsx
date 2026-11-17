"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cancelActiveJob } from "@/app/live/(shell)/settings/actions";
import { useLang, useT } from "@/components/i18n/language-provider";
import { useJobProgress } from "@/components/live/job-progress-provider";
import { canCancel, isTerminal, jobHref, jobStatusLabel, jobToast } from "@/lib/job-feedback";

/** Shell-wide collect/fetch progress + completion toast. Prod only (writes are owner-only). */
export function JobIndicator({ writable }: { writable: boolean }) {
  return writable ? <JobIndicatorInner /> : null;
}

function JobIndicatorInner() {
  const lang = useLang();
  const t = useT();
  // Shared foreground-job snapshot from JobProgressProvider: one poller feeds the chip,
  // the in-page status line and the completion toast.
  const { job } = useJobProgress();
  const [toast, setToast] = useState<{ text: string; href: string; id: number } | null>(null);
  const seen = useRef<number | null>(null);

  // Completion toast fires once per terminal job, driven by the shared snapshot.
  useEffect(() => {
    if (!job || !isTerminal(job.status)) return;
    if (seen.current === job.id) return;
    seen.current = job.id;
    setToast({ text: jobToast(job, lang), href: jobHref(job), id: job.id });
  }, [job, lang]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8_000);
    return () => clearTimeout(timer);
  }, [toast]);

  const cancel = job && canCancel(job) && (
    <form action={cancelActiveJob}>
      <input type="hidden" name="id" value={job.id} />
      <button className="job-chip-cancel" type="submit">
        {t("ยกเลิก")}
      </button>
    </form>
  );

  return (
    <>
      {job ? (
        <span className="job-chip" role="status" aria-live="polite">
          <i aria-hidden="true" />
          {jobStatusLabel(job.status, lang)}
          {job.total > 0 ? ` ${job.progress}/${job.total}` : ""}
          {cancel}
        </span>
      ) : null}
      {toast ? (
        <div className="job-toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          <Link href={toast.href}>{t("ดูผลลัพธ์")}</Link>
          <button type="button" onClick={() => setToast(null)} aria-label={t("ปิด")}>
            ✕
          </button>
        </div>
      ) : null}
    </>
  );
}
