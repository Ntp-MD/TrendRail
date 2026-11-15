/** Pure helpers for the global job chip/toast; no React or server imports. */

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

export function jobStatusLabel(status: string): string {
  return LABELS[status] ?? status;
}

export function canCancel(job: Pick<FeedbackJob, "kind" | "status">): boolean {
  return job.kind === "collect" && (job.status === "queued" || job.status === "running");
}

export function jobToast(job: FeedbackJob): string {
  if (job.status === "done") {
    const count = job.total > 0 ? ` · ${job.progress}/${job.total} รายการ` : "";
    return `เก็บข้อมูลเสร็จแล้ว${count}`;
  }
  if (job.status === "cancelled") return "ยกเลิกงานแล้ว";
  return `งาน #${job.id} ผิดพลาด · ${job.error || "ไม่ทราบสาเหตุ"}`;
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
