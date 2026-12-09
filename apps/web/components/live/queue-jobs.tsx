"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import type { RecentJob } from "@/lib/data/jobs";
import { sourceLabel } from "@/lib/data/sources";
import { type Lang, tr } from "@/lib/i18n";
import { canCancel, canDiscard, dailyJobNumbers, jobHref } from "@/lib/job-feedback";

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

const JOB_STATUS: Record<string, string> = {
  queued: "รอคิว",
  running: "กำลังทำงาน",
  done: "เสร็จแล้ว",
  error: "ผิดพลาด",
  cancelled: "ยกเลิกแล้ว",
};

/** Waiting-state copy for a queued device job; the page derives `device_wait`. */
const DEVICE_WAIT_LABEL: Record<string, string> = {
  offline: "รออุปกรณ์ออนไลน์",
  paused: "รออุปกรณ์ที่หยุดชั่วคราว",
  revoked: "อุปกรณ์ถูกเพิกถอน",
  login_required: "รอเข้าสู่ระบบแหล่งข่าว",
  challenge: "รอการยืนยันจากแหล่งข่าว",
  unsupported: "แหล่งข่าวไม่รองรับบนอุปกรณ์นี้",
};

/** The useful next step for a waiting or finished device job. */
const DEVICE_WAIT_NEXT: Record<string, string> = {
  offline: "เปิดคอมพิวเตอร์และเชื่อมต่ออินเทอร์เน็ต — งานจะเริ่มเองเมื่ออุปกรณ์กลับมาออนไลน์",
  paused: "ไปที่ Settings → อุปกรณ์ แล้วกดทำงานต่อ",
  revoked: "จับคู่อุปกรณ์ใหม่แล้วเริ่มงานอีกครั้ง",
  login_required: "เปิดแอป TrendRail Agent แล้วเชื่อมต่อแหล่งข่าวอีกครั้ง",
  challenge: "เปิดแอปแล้วผ่านการยืนยันจากแหล่งข่าวก่อน",
  unsupported: "เลือกแหล่งข่าวอื่นหรือรันบนเซิร์ฟเวอร์แทน",
};

/** Sanitized server reason codes (raw codes are never echoed to the page). */
const DEVICE_ERROR_REASON: Record<string, string> = {
  attempt_expired: "ความพยายามครั้งก่อนหมดอายุ — งานจะถูกมอบหมายใหม่เมื่ออุปกรณ์พร้อม",
  device_offline: "อุปกรณ์ออฟไลน์",
  device_paused: "อุปกรณ์หยุดชั่วคราว",
  login_required: "แหล่งข่าวต้องเข้าสู่ระบบใหม่",
  interrupted: "งานถูกขัดจังหวะ",
};

const DEVICE_RETRY_NEXT = "กดค้นหาอีกครั้งเพื่อเริ่มงานใหม่";
const DEVICE_FAILED_NEXT = "เปิดแอป TrendRail Agent แล้วลองอีกครั้ง";

function isDeviceJob(job: RecentJob): boolean {
  return job.execution_target === "device";
}

/** Running/completed device labels are attributed to the assigned computer. */
function statusLabelOf(job: RecentJob, lang: Lang): string {
  if (isDeviceJob(job)) {
    if (job.status === "queued" && job.device_wait) {
      return tr(lang, DEVICE_WAIT_LABEL[job.device_wait] ?? "รออุปกรณ์");
    }
    if (job.status === "running") return tr(lang, "กำลังทำงานบนอุปกรณ์");
    if (job.status === "done") return tr(lang, "เสร็จแล้วบนอุปกรณ์");
    if (job.status === "error") return tr(lang, "ผิดพลาดบนอุปกรณ์");
  }
  return tr(lang, JOB_STATUS[job.status] ?? job.status);
}

function nextActionOf(job: RecentJob, lang: Lang): string | null {
  if (!isDeviceJob(job)) return null;
  if (job.status === "queued" && job.device_wait) {
    return tr(lang, DEVICE_WAIT_NEXT[job.device_wait] ?? "");
  }
  if (job.status === "cancelled") return tr(lang, DEVICE_RETRY_NEXT);
  if (job.status === "error") return tr(lang, DEVICE_FAILED_NEXT);
  return null;
}

function errorTextOf(job: RecentJob, lang: Lang): string | null {
  if (job.error) return job.error;
  if (!job.error_reason) return null;
  return tr(lang, DEVICE_ERROR_REASON[job.error_reason] ?? "อุปกรณ์ไม่พร้อม");
}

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

function percentOf(source: PerSourceEntry): number | null {
  const { done, total } = source;
  if (
    typeof done === "number" &&
    Number.isFinite(done) &&
    typeof total === "number" &&
    Number.isFinite(total) &&
    total > 0
  ) {
    return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
  }
  if (source.status === "done" || source.status === "skipped") return 100;
  return null;
}

export function QueueHistory({ jobs, lang }: { jobs: RecentJob[]; lang: Lang }) {
  if (!jobs.length) return null;
  const numbers = dailyJobNumbers(jobs);
  const dateFormat = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    timeZone: "Asia/Bangkok",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <ol
      className="queue-history"
      aria-label={lang === "th" ? "สถานะงานล่าสุด" : "Recent job statuses"}
    >
      {jobs.map((job) => {
        const createdAt = Date.parse(job.created_at);
        return (
          <li key={job.id} data-status={job.status}>
            <a href={`#queue-row-${job.id}`}>
              <span className="queue-timeline-mark" aria-hidden="true" />
              <strong>#{numbers.get(job.id) ?? job.id}</strong>
              <span className="queue-timeline-state">{statusLabelOf(job, lang)}</span>
              {Number.isFinite(createdAt) ? (
                <time dateTime={job.created_at}>{dateFormat.format(createdAt)}</time>
              ) : null}
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Recent jobs table with one summary row plus one detail row per job. The detail row
 * exists in the DOM even when collapsed so aria-controls always points at a real node.
 * Cancel/discard keep their original forms, ids and permission gates.
 */
export function QueueJobs({
  jobs,
  lang,
  preview = false,
  canManage,
  workerOnline,
  cancelAction,
  discardAction,
}: {
  jobs: RecentJob[];
  lang: Lang;
  preview?: boolean;
  canManage: boolean;
  workerOnline: boolean | null;
  cancelAction: JobAction;
  discardAction: JobAction;
}) {
  const idPrefix = useId();
  const dailyNumbers = useMemo(() => dailyJobNumbers(jobs), [jobs]);
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const running = jobs.find((job) => job.status === "running" && sourcesOf(job).length);
    return new Set(running ? [running.id] : []);
  });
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
    <table className="queue-table">
      <caption className="visually-hidden">{tr(lang, "งานล่าสุด")}</caption>
      <thead>
        <tr>
          <th scope="col">{tr(lang, "งาน")}</th>
          <th scope="col">{tr(lang, "ประเภทงาน")}</th>
          <th scope="col">{tr(lang, "สถานะ")}</th>
          <th scope="col">{tr(lang, "ความคืบหน้า")}</th>
          <th scope="col">{tr(lang, "ผิดพลาด")}</th>
          <th scope="col">{tr(lang, "จัดการ")}</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => {
          const sources = sourcesOf(job);
          const detailId = `${idPrefix}-${job.id}`;
          const cancellable = canCancel(job);
          const discardable = canDiscard(job, workerOnline);
          const deviceJob = isDeviceJob(job);
          const nextAction = nextActionOf(job, lang);
          const errorText = errorTextOf(job, lang);
          return (
            <Fragment key={job.id}>
              <tr
                id={`queue-row-${job.id}`}
                tabIndex={-1}
                className="job-summary-row"
                data-target={job.execution_target ?? "server"}
              >
                <td>
                  {sources.length ? (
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
                      #{dailyNumbers.get(job.id) ?? job.id} {tr(lang, "แหล่งข่าว")} ({sources.length})
                    </button>
                  ) : (
                    <span>#{dailyNumbers.get(job.id) ?? job.id}</span>
                  )}
                </td>
                <td>
                  {tr(lang, JOB_KIND[job.kind] ?? "งานเก็บข้อมูล")}
                  {job.payload?.keyword || job.payload?.q ? (
                    <small className="queue-keyword">{job.payload.keyword || job.payload.q}</small>
                  ) : null}
                </td>
                <td>
                  <span className="queue-job-status" data-status={job.status}>
                    {statusLabelOf(job, lang)}
                  </span>
                  {deviceJob && job.device ? (
                    <span className="queue-device-name">{job.device.label}</span>
                  ) : null}
                  {nextAction ? <span className="chart-note note-block">{nextAction}</span> : null}
                  {job.status === "done" &&
                    (job.kind === "fetch" || job.kind === "refresh_views") && (
                      <Link className="queue-results" href={jobHref(job)}>
                        {tr(lang, "ดูผลลัพธ์")}
                      </Link>
                    )}
                </td>
                <td data-label={tr(lang, "ความคืบหน้า")}>
                  {job.total > 0 ? `${job.progress}/${job.total}` : "—"}
                </td>
                <td
                  className="job-error"
                  data-empty={!errorText}
                  data-label={tr(lang, "ผิดพลาด")}
                  title={errorText ?? undefined}
                >
                  {errorText ?? "—"}
                </td>
                <td>
                  <div className="row-actions">
                    {cancellable ? (
                      <form
                        action={preview ? undefined : cancelAction}
                        hidden={!canManage && !preview}
                      >
                        <input type="hidden" name="id" value={job.id} />
                        <SubmitButton
                          className="mini-btn danger"
                          disabled={preview}
                          pendingTh="กำลังดำเนินการ…"
                        >
                          {tr(lang, "ยกเลิก")}
                        </SubmitButton>
                      </form>
                    ) : null}
                    {discardable ? (
                      <form
                        action={preview ? undefined : discardAction}
                        hidden={!canManage && !preview}
                      >
                        <input type="hidden" name="id" value={job.id} />
                        <SubmitButton
                          className="mini-btn danger"
                          disabled={preview}
                          pendingTh="กำลังดำเนินการ…"
                        >
                          {tr(lang, "ทิ้งงาน")}
                        </SubmitButton>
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
                          const sourceName = sourceLabel(source.source);
                          return (
                            <li className="queue-source" key={source.source || String(index)}>
                              <span className="queue-source-name">{sourceName}</span>
                              <span className="queue-source-status" data-status={source.status}>
                                {tr(lang, SOURCE_STATUS[source.status] ?? source.status)}
                              </span>
                              <span className="queue-source-time">{elapsedOf(source, now)}</span>
                              {percent === null ? (
                                <span className="chart-note">
                                  {lang === "th" ? "ไม่ทราบความคืบหน้า" : "Progress unknown"}
                                </span>
                              ) : (
                                <div
                                  className="queue-source-bar"
                                  role="progressbar"
                                  aria-label={`${sourceName}: ${tr(lang, "ความคืบหน้า")}`}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={percent}
                                  data-status={source.status}
                                >
                                  <span style={{ transform: `scaleX(${percent / 100})` }} />
                                </div>
                              )}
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
