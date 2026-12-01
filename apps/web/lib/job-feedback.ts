/** Pure helpers for the global job chip/toast; no React or server imports. */

import { isInlineSource } from "@/lib/data/sources";
import { type Lang, trTemplate } from "@/lib/i18n";

export type FeedbackJob = {
  id: number;
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  execution_target?: "server" | "device" | "hosted";
  payload?: { q?: string; keyword?: string; profile_id?: string; sources?: string[] } | null;
  lease_until?: string | null;
  created_at?: string;
};

const bangkokDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Postgres accepts this bound directly and it also identifies the Bangkok calendar day. */
export function bangkokDayStart(timestamp: number): string {
  const parts = Object.fromEntries(
    bangkokDay.formatToParts(timestamp).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T00:00:00+07:00`;
}

export function dailyJobNumbers(
  jobs: ReadonlyArray<{ id: number; created_at?: string | null; precedingDayJobs?: number }>,
): Map<number, number> {
  const numbers = new Map<number, number>();
  const days = new Map<
    string,
    Array<{ id: number; timestamp: number; micros: number; offset: number }>
  >();
  for (const job of jobs) {
    const timestamp = Date.parse(job.created_at ?? "");
    if (!Number.isFinite(timestamp)) {
      numbers.set(job.id, job.id);
      continue;
    }
    const day = bangkokDayStart(timestamp);
    const bucket = days.get(day) ?? [];
    // Date.parse drops sub-millisecond precision from PostgreSQL timestamps.
    const fraction = job.created_at?.match(/\.(\d+)/)?.[1] ?? "";
    const micros = Number(fraction.padEnd(6, "0").slice(3, 6));
    bucket.push({ id: job.id, timestamp, micros, offset: job.precedingDayJobs ?? 0 });
    days.set(day, bucket);
  }
  for (const bucket of days.values()) {
    bucket.sort((a, b) => a.timestamp - b.timestamp || a.micros - b.micros || a.id - b.id);
    const offset = bucket[0].offset;
    for (const [index, { id }] of bucket.entries()) numbers.set(id, offset + index + 1);
  }
  return numbers;
}

const TERMINAL = new Set(["done", "error", "cancelled"]);

const LABELS: Record<string, string> = {
  queued: "รอคิว",
  running: "กำลังเก็บ",
  done: "เสร็จแล้ว",
  error: "ผิดพลาด",
  cancelled: "ยกเลิกแล้ว",
};

export function isWaitingForDevice(job: Pick<FeedbackJob, "status" | "execution_target">): boolean {
  return job.status === "queued" && job.execution_target === "device";
}

export function isTerminal(status: string): boolean {
  return TERMINAL.has(status);
}

export function jobRunner(job: Pick<FeedbackJob, "execution_target" | "kind" | "payload">) {
  if (job.execution_target === "device") return "device";
  if (job.execution_target === "hosted") return "inline-capable";
  if (job.kind === "collect" || job.kind === "refresh_views") return "worker";
  if (job.kind !== "fetch") return "unknown";
  if (job.payload?.profile_id) return "worker";
  if (!job.payload?.sources?.length) return "unknown";
  return job.payload.sources.some(isInlineSource) ? "inline-capable" : "worker";
}

export function jobStatusLabel(status: string, lang: Lang): string {
  return trTemplate(lang, LABELS[status] ?? status, {});
}

export function canCancel(job: Pick<FeedbackJob, "kind" | "status">): boolean {
  return job.status === "queued" || job.status === "running";
}

/** A queued job with no worker to claim it, or a running job whose lease has lapsed. */
export function canDiscard(
  job: Pick<
    FeedbackJob,
    "status" | "lease_until" | "kind" | "execution_target" | "payload" | "created_at"
  >,
  workerOnline: boolean | null,
  now: number = Date.now(),
): boolean {
  if (job.status === "queued" && job.execution_target === "hosted") {
    return Date.parse(job.created_at ?? "") <= now - 60_000;
  }
  if (job.status === "queued") return workerOnline === false && jobRunner(job) === "worker";
  if (job.status === "running") {
    const lease = job.lease_until ? Date.parse(job.lease_until) : NaN;
    return Number.isFinite(lease) && lease <= now;
  }
  return false;
}

export function jobToast(job: FeedbackJob, lang: Lang): string {
  const original = originalJobToast(job, lang);
  const keyword = (job.payload?.keyword ?? job.payload?.q ?? "").trim();
  if (job.status !== "done" || job.error || !keyword) return original;
  if (job.kind === "fetch" || job.kind === "refresh_views") {
    return `${original} '${keyword}'`;
  }
  return original;
}

function originalJobToast(job: FeedbackJob, lang: Lang): string {
  if (job.status === "done" && !job.error) {
    if (job.kind === "fetch") return trTemplate(lang, "ค้นหาเสร็จแล้ว", {});
    if (job.kind === "refresh_views") return trTemplate(lang, "รีเฟรชยอดวิวเสร็จแล้ว", {});
    return trTemplate(lang, "เก็บข้อมูลเสร็จแล้ว", {});
  }
  if (job.status === "cancelled") return trTemplate(lang, "ยกเลิกงานแล้ว", {});
  return trTemplate(lang, "งาน #{id} ผิดพลาด · {error}", {
    id: String(job.id),
    error: job.error || trTemplate(lang, "ไม่ทราบสาเหตุ", {}),
  });
}

/** Where the toast should send the owner after the job finishes. */
export function jobHref(job: Pick<FeedbackJob, "kind" | "payload">): string {
  const keyword = (job.payload?.keyword ?? job.payload?.q ?? "").trim();
  if (job.kind === "fetch" || job.kind === "refresh_views") {
    if (keyword) return `/live/items?keyword=${encodeURIComponent(keyword)}`;
    if (job.payload?.profile_id)
      return `/live/items?profile=${encodeURIComponent(job.payload.profile_id)}`;
    return "/live/items";
  }
  return "/live/settings";
}

/**
 * Polling endpoint projection. A job payload can carry per-source details, but the chip and
 * toast need only the collection scope and selected sources.
 */
export function slimFeedbackJob(job: unknown): FeedbackJob | null {
  if (!job || typeof job !== "object") return null;
  const raw = job as Record<string, unknown>;
  if (typeof raw.id !== "number" || !Number.isFinite(raw.id)) return null;
  const payloadRaw = raw.payload;
  let payload: FeedbackJob["payload"] = null;
  if (payloadRaw && typeof payloadRaw === "object") {
    const source = payloadRaw as Record<string, unknown>;
    const slim: NonNullable<FeedbackJob["payload"]> = {};
    if (typeof source.q === "string") slim.q = source.q;
    if (typeof source.keyword === "string") slim.keyword = source.keyword;
    if (typeof source.profile_id === "string") slim.profile_id = source.profile_id;
    if (Array.isArray(source.sources))
      slim.sources = source.sources.filter((s): s is string => typeof s === "string");
    payload = Object.keys(slim).length ? slim : null;
  }
  return {
    id: raw.id,
    kind: String(raw.kind ?? ""),
    status: String(raw.status ?? ""),
    progress: Number(raw.progress ?? 0),
    total: Number(raw.total ?? 0),
    error: typeof raw.error === "string" ? raw.error : null,
    execution_target:
      raw.execution_target === "server" ||
      raw.execution_target === "device" ||
      raw.execution_target === "hosted"
        ? raw.execution_target
        : undefined,
    payload,
    lease_until: typeof raw.lease_until === "string" ? raw.lease_until : null,
    created_at: typeof raw.created_at === "string" ? raw.created_at : undefined,
  };
}
