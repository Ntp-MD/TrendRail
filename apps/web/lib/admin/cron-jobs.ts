/**
 * Central cron jobs the owner console can trigger manually. Shared by the
 * `POST /api/admin/cron` route (validation) and the console UI (buttons) so
 * the job ids have exactly one definition.
 */
export const ADMIN_CRON_JOBS = [
  "central-ingest",
  "central-consensus",
  "authority-ingest",
  "pain-points",
  "weekly-digest",
  "morning-brief",
  "crowd-index",
] as const;

export type AdminCronJob = (typeof ADMIN_CRON_JOBS)[number];

export const ADMIN_CRON_JOB_LABELS: Record<AdminCronJob, string> = {
  "central-ingest": "Central Ingest",
  "central-consensus": "Central Consensus",
  "authority-ingest": "Authority Ingest",
  "pain-points": "Pain Points",
  "weekly-digest": "Weekly Digest",
  "morning-brief": "Morning Brief",
  "crowd-index": "Crowd Index",
};

export function isAdminCronJob(value: unknown): value is AdminCronJob {
  return typeof value === "string" && (ADMIN_CRON_JOBS as readonly string[]).includes(value);
}
