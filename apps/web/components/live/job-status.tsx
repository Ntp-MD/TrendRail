"use client";

import { useT } from "@/components/i18n/language-provider";
import { useJobProgress } from "@/components/live/job-progress-provider";

const LABELS: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  done: "Done",
  error: "Error",
  cancelled: "Cancelled",
};

/**
 * In-page status line for a URL-selected foreground job. Reads the shared
 * JobProgressProvider snapshot rather than running its own poll, so the indicator chip and
 * this line never issue duplicate requests for the same job id.
 */
export function JobStatus({ jobId }: { jobId: number }) {
  const t = useT();
  const { job, worker, jobId: snapshotId } = useJobProgress();

  if (snapshotId !== jobId || !job) return <div className="status">Job #{jobId} · loading…</div>;

  const hint =
    job.status === "queued" && !worker.online
      ? "Worker offline — job stays queued. Start the appropriate worker on the owner's PC."
      : job.status === "queued"
        ? "Worker online — waiting for it to claim the job."
        : "";
  const cancelHint =
    job.status === "queued" || job.status === "running"
      ? t("ยกเลิกได้จากแถบด้านบนหรือ Settings → ประวัติงานเก็บข้อมูล")
      : "";

  return (
    <div
      className={job.status === "error" ? "status err" : "status"}
      role="status"
      aria-live="polite"
    >
      Job #{job.id} · {LABELS[job.status] ?? job.status}
      {job.total > 0 ? ` · ${job.progress}/${job.total}` : ""}
      {job.error ? ` · ${job.error}` : ""}
      {hint ? <div>{hint}</div> : null}
      {cancelHint ? <div>{cancelHint}</div> : null}
    </div>
  );
}
