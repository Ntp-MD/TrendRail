"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cancelActiveJob } from "@/app/live/(shell)/settings/actions";
import { useLang, useT } from "@/components/i18n/language-provider";
import {
  canCancel,
  type FeedbackJob,
  isTerminal,
  jobHref,
  jobStatusLabel,
  jobToast,
} from "@/lib/job-feedback";

const ACTIVE_POLL_MS = 12_000;
const JOB_POLL_MS = 2_500;

/** Shell-wide collect/fetch progress + completion toast. Prod only (writes are owner-only). */
export function JobIndicator({ writable }: { writable: boolean }) {
  return writable ? <JobIndicatorInner /> : null;
}

function JobIndicatorInner() {
  const lang = useLang();
  const t = useT();
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const paramId = Number(search.get("job") || 0) || null;
  const [jobId, setJobId] = useState<number | null>(paramId);
  const [job, setJob] = useState<FeedbackJob | null>(null);
  const [toast, setToast] = useState<{ text: string; href: string } | null>(null);
  const dismissed = useRef<Set<number>>(new Set());

  // Discover jobs started from another page (or after a refresh).
  useEffect(() => {
    if (paramId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const res = await fetch("/api/jobs/active", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { job: FeedbackJob | null };
          if (!stop && data.job && !dismissed.current.has(data.job.id)) setJobId(data.job.id);
        }
      } catch {
        /* keep polling */
      }
      if (!stop) timer = setTimeout(check, ACTIVE_POLL_MS);
    }
    check();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [paramId]);

  // Poll the selected job until it reaches a terminal state.
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { job: FeedbackJob | null };
          const current = data.job;
          if (!stop && current) {
            setJob(current);
            if (isTerminal(current.status)) {
              dismissed.current.add(current.id);
              setToast({ text: jobToast(current, lang), href: jobHref(current) });
              setJob(null);
              setJobId(null);
              if (paramId) router.replace(pathname, { scroll: false });
              return;
            }
          }
        }
      } catch {
        /* keep polling */
      }
      if (!stop) timer = setTimeout(tick, JOB_POLL_MS);
    }
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [jobId, paramId, pathname, router, lang]);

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
