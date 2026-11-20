import "server-only";

import { createHash } from "node:crypto";

import spec from "../../../../backend/device_agent/protocol.json";

export type CompletionRequest = {
  jobId: number;
  attemptId: string;
  deviceId: string;
  receiptId: string;
  items: Array<{ url: string; title: string }>;
};

export type CompletionStore = {
  jobs: Map<number, Record<string, unknown>>;
  devices: Map<string, { revoked: boolean }>;
  receipts: Map<string, { digest: string; inserted: number }>;
  items: Array<Record<string, unknown>>;
};

export type CompletionResult =
  | { ok: true; receiptId: string; inserted: number; replay: boolean }
  | { ok: false; reason: string };

export function digestOf(request: CompletionRequest): string {
  const normalized = request.items
    .map((item) => ({ url: String(item.url ?? ""), title: String(item.title ?? "") }))
    .sort((a, b) => a.url.localeCompare(b.url));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

/**
 * Fenced completion for a device attempt. Inject store and clock so replay, cancellation,
 * revocation and lease expiry are tested without a database or real time.
 */
export function completeAttempt(
  store: CompletionStore,
  request: CompletionRequest,
  now: number,
): CompletionResult {
  const job = store.jobs.get(request.jobId);
  if (!job) return { ok: false, reason: "unknown_job" };
  if (job.cancel_requested) return { ok: false, reason: "cancelled" };
  if (store.devices.get(request.deviceId)?.revoked) return { ok: false, reason: "revoked" };
  if (job.device_id !== request.deviceId) return { ok: false, reason: "device" };
  if (job.attempt_id !== request.attemptId) return { ok: false, reason: "attempt" };
  if (typeof job.lease_until === "string" && now >= Date.parse(job.lease_until)) {
    return { ok: false, reason: "lease" };
  }
  const digest = digestOf(request);
  const existing = store.receipts.get(request.receiptId);
  if (existing) {
    if (existing.digest !== digest) return { ok: false, reason: "conflict" };
    return {
      ok: true,
      receiptId: request.receiptId,
      inserted: existing.inserted,
      replay: true,
    };
  }
  if (job.status !== "running") return { ok: false, reason: "status" };

  const limit = spec.limits.max_records;
  const accepted = request.items
    .slice(0, limit)
    .filter(
      (item) => typeof item.url === "string" && /^https:\/\/(www\.)?tiktok\.com\//.test(item.url),
    );
  if (accepted.length !== Math.min(request.items.length, limit)) {
    return { ok: false, reason: "invalid_item" };
  }

  store.items.push(
    ...accepted.map((item) => ({
      ...item,
      workspace_id: job.workspace_id,
      job_id: job.id,
      source: "tiktok",
    })),
  );
  store.receipts.set(request.receiptId, { digest, inserted: accepted.length });
  job.status = "done";
  job.finished_at = new Date(now).toISOString();
  return { ok: true, receiptId: request.receiptId, inserted: accepted.length, replay: false };
}
