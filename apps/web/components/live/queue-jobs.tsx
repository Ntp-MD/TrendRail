"use client";

import { Fragment, useEffect, useId, useState } from "react";

import type { RecentJob } from "@/lib/data/jobs";
import { sourceLabel } from "@/lib/data/sources";
import { type Lang, tr } from "@/lib/i18n";
import { canCancel, canDiscard } from "@/lib/job-feedback";

type PerSourceEntry = NonNullable<NonNullable<RecentJob["payload"]>["perSource"]>[string];

type JobAction = (form: FormData) => void | Promise<void>;

const SOURCE_STATUS: Record<string, string> = {
  queued: "รอคิว",
  running: "กำลังดำเนินการ",
  done: "เสร็จแล้ว",
  error: "ผิดพลาด",
  skipped: "ข้ามแล้ว",
};

const JOB_KIND: Record<string, string> = {
  fetch: "เริ่มค้นหาด้วยตนเอง",
  refresh_views: "รีเฟรชยอดวิว",
  collect: "งานเก็บข้อมูล",
};

/** Backend writes perSource as an object keyed by source, not an array. */
function sourcesOf(job: RecentJob): PerSourceEntry[] {
  return Object.values(job.payload?.perSource ?? {});
}

function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

/** Use the recorded finish time once known; only a running source keeps ticking. */
function elapsedOf(source: PerSourceEntry, now: number): string {
  const started = source.startedAt ? Date.parse(source.startedAt) : NaN;
  const ended = source.finishedAt ? Date.parse(source.finishedAt) : now;
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return "—";
  return formatClock(ended - started);
}

function percentOf(source: PerSourceEntry): number {
  const { done, total } = source;
  if (typeof done === "number" && typeof total === "number" && total > 0) {
    return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
  }
  if (source.status === "done" || source.status === "skipped") return 100;
  return 0;
}

/**
 * Recent jobs table with one summary row plus one detail row per job. The detail row
 * exists in the DOM even when collapsed so aria-controls always points at a real node.
 * Cancel/discard keep their original forms, ids and permission gates.
 */
export function QueueJobs({
  jobs,
  lang,
  preview,
  canManage,
  workerOnline,
  cancelAction,
  discardAction,
}: {
  jobs: RecentJob[];
  lang: Lang;
  preview: boolean;
  canManage: boolean;
  workerOnline: boolean;
  cancelAction: JobAction;
  discardAction: JobAction;
}) {
  const idPrefix = useId();
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [now, setNow] = useState(0);

  const hasRunningSource = jobs.some((job) =>
    sourcesOf(job).some((source) => source.status === "running"),
  );
  useEffect(() => {
    setNow(Date.now());
    if (!hasRunningSource) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasRunningSource]);

  function toggle(id: number) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col">{tr(lang, "ประเภทงาน")}</th>
          <th scope="col">Status</th>
          <th scope="col">Progress</th>
          <th scope="col">Error</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => {
          const sources = sourcesOf(job);
          const detailId = `${idPrefix}-${job.id}`;
          const cancellable = canCancel(job);
          const discardable = canDiscard(job, workerOnline);
          return (
            <Fragment key={job.id}>
              <tr className="job-summary-row">
                <td>
                  <button
                    className="job-expand"
                    type="button"
                    aria-expanded={expanded.has(job.id)}
                    aria-controls={detailId}
                    onClick={() => toggle(job.id)}
                  >
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                      <path d="m6 4 4 4-4 4" />
                    </svg>
                    #{job.id}
                  </button>
                </td>
                <td>{tr(lang, JOB_KIND[job.kind] ?? "งานเก็บข้อมูล")}</td>
                <td>{job.status}</td>
                <td>{job.total > 0 ? `${job.progress}/${job.total}` : "—"}</td>
                <td className="job-error" title={job.error ?? undefined}>
                  {job.error ?? "—"}
                </td>
                <td>
                  <div className="row-actions">
                    {cancellable ? (
                      <form
                        action={preview ? undefined : cancelAction}
                        hidden={!canManage && !preview}
                      >
                        <input type="hidden" name="id" value={job.id} />
                        <button className="mini-btn danger" type="submit" disabled={preview}>
                          Cancel
                        </button>
                      </form>
                    ) : null}
                    {discardable ? (
                      <form
                        action={preview ? undefined : discardAction}
                        hidden={!canManage && !preview}
                      >
                        <input type="hidden" name="id" value={job.id} />
                        <button className="mini-btn danger" type="submit" disabled={preview}>
                          {tr(lang, "ทิ้งงาน")}
                        </button>
                      </form>
                    ) : null}
                    {!cancellable && !discardable ? "—" : null}
                  </div>
                </td>
              </tr>
              <tr className="queue-detail-row" id={detailId} hidden={!expanded.has(job.id)}>
                <td colSpan={6}>
                  <div className="queue-detail">
                    {sources.length ? (
                      <ul className="queue-source-list">
                        {sources.map((source, index) => {
                          const percent = percentOf(source);
                          return (
                            <li className="queue-source" key={source.source || String(index)}>
                              <span className="queue-source-name">
                                {sourceLabel(source.source)}
                              </span>
                              <span className="queue-source-status" data-status={source.status}>
                                {tr(lang, SOURCE_STATUS[source.status] ?? source.status)}
                              </span>
                              <span className="queue-source-time">{elapsedOf(source, now)}</span>
                              <div
                                className="queue-source-bar"
                                role="progressbar"
                                aria-label={tr(lang, "ความคืบหน้า")}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={percent}
                                data-status={source.status}
                              >
                                <span style={{ width: `${percent}%` }} />
                              </div>
                              {typeof source.items === "number" ? (
                                <span className="queue-source-items">
                                  {source.items.toLocaleString("en-US")} {tr(lang, "รายการ")}
                                </span>
                              ) : null}
                              {source.error ? (
                                <span className="queue-source-error">{source.error}</span>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="queue-empty">{tr(lang, "ไม่มีข้อมูลแยกตามแหล่งข่าว")}</p>
                    )}
                  </div>
                </td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
