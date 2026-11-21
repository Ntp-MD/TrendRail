/** Pure helpers for the global job chip/toast; no React or server imports. */

import { type Lang, trTemplate } from "@/lib/i18n";

export type FeedbackJob = {
  id: number;
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  execution_target?: "server" | "device";
  payload?: { q?: string; keyword?: string } | null;
  lease_until?: string | null;
  created_at?: string;
};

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

export function jobStatusLabel(status: string, lang: Lang): string {
  return trTemplate(lang, LABELS[status] ?? status, {});
}

export function canCancel(job: Pick<FeedbackJob, "kind" | "status">): boolean {
  return job.status === "queued" || job.status === "running";
}

/** A queued job with no worker to claim it, or a running job whose lease has lapsed. */
export function canDiscard(
  job: Pick<FeedbackJob, "status" | "lease_until">,
  workerOnline: boolean,
  now: number = Date.now(),
): boolean {
  if (job.status === "queued") return !workerOnline;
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
  if (job.kind === "fetch") {
    return keyword ? `/live?keyword=${encodeURIComponent(keyword)}` : "/live";
  }
  if (job.kind === "refresh_views") {
    return keyword ? `/live/items?keyword=${encodeURIComponent(keyword)}` : "/live/items";
  }
  return "/live/settings";
}
