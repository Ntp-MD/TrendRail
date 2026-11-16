/** Pure helpers for the global job chip/toast; no React or server imports. */

import { type Lang, trTemplate } from "@/lib/i18n";

export type FeedbackJob = {
  id: number;
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  payload?: { q?: string; keyword?: string } | null;
};

const TERMINAL = new Set(["done", "error", "cancelled"]);

const LABELS: Record<string, string> = {
  queued: "รอคิว",
  running: "กำลังเก็บ",
  done: "เสร็จแล้ว",
  error: "ผิดพลาด",
  cancelled: "ยกเลิกแล้ว",
};

export function isTerminal(status: string): boolean {
  return TERMINAL.has(status);
}

export function jobStatusLabel(status: string, lang: Lang): string {
  return trTemplate(lang, LABELS[status] ?? status, {});
}

export function canCancel(job: Pick<FeedbackJob, "kind" | "status">): boolean {
  return job.kind === "collect" && (job.status === "queued" || job.status === "running");
}

export function jobToast(job: FeedbackJob, lang: Lang): string {
  if (job.status === "done") {
    const count =
      job.total > 0
        ? trTemplate(lang, " · {done}/{total} รายการ", {
            done: String(job.progress),
            total: String(job.total),
          })
        : "";
    return trTemplate(lang, "เก็บข้อมูลเสร็จแล้ว{count}", { count });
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
