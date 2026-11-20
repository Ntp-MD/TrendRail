import "server-only";

import { createHash } from "node:crypto";

import spec from "../../../../backend/device_agent/protocol.json";

const URL_PREFIXES = spec.source_url_prefixes as Record<string, string[]>;
const SUPPORTED = new Set<string>(spec.supported_sources);
const METRICS = new Set(["views", "plays", "likes"]);

export type CompletionItem = {
  url: string;
  title: string;
  body?: string;
  author?: string;
  score?: number;
  views?: number | null;
  metric?: "views" | "plays" | "likes" | null;
  published?: string | null;
};

export type CompletionRequest = {
  jobId: number;
  attemptId: string;
  deviceId: string;
  receiptId: string;
  source: string;
  items: CompletionItem[];
};

export type NormalizedItems = { ok: true; items: CompletionItem[] } | { ok: false; reason: string };

const MAX = {
  url: 2048,
  title: 500,
  body: 2000,
  author: 200,
  receipt: 128,
};

function boundedText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.slice(0, limit) : "";
}

function looksExecutable(value: string): boolean {
  return /<\s*script|javascript:|data:text\/html/i.test(value);
}

function integer(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : Number.NaN;
}

/**
 * Source-specific validation and normalization of one device submission. The device controls
 * these fields, so anything outside the bounded shape is rejected rather than clipped into a
 * false success. Workspace/owner/keyword/source provenance is never accepted from here.
 */
export function normalizeCompletionItems(source: string, rawItems: unknown): NormalizedItems {
  if (!SUPPORTED.has(source)) return { ok: false, reason: "unsupported_source" };
  if (!Array.isArray(rawItems)) return { ok: false, reason: "invalid_item" };
  if (rawItems.length > spec.limits.max_records) return { ok: false, reason: "invalid_item" };

  const prefixes = URL_PREFIXES[source] ?? [];
  const items: CompletionItem[] = [];
  const seen = new Set<string>();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") return { ok: false, reason: "invalid_item" };
    const row = raw as Record<string, unknown>;
    const url = boundedText(row.url, MAX.url);
    if (!url || url.length > MAX.url) return { ok: false, reason: "invalid_item" };
    if (!url.startsWith("https://")) return { ok: false, reason: "invalid_item" };
    if (!prefixes.some((prefix) => url.startsWith(prefix))) {
      return { ok: false, reason: "invalid_item" };
    }
    const title = boundedText(row.title, MAX.title);
    const body = boundedText(row.body, MAX.body);
    const author = boundedText(row.author, MAX.author);
    if (looksExecutable(title) || looksExecutable(body) || looksExecutable(author)) {
      return { ok: false, reason: "invalid_item" };
    }
    const score = integer(row.score);
    const views = integer(row.views);
    if (Number.isNaN(score) || Number.isNaN(views)) return { ok: false, reason: "invalid_item" };
    const metric =
      typeof row.metric === "string" && METRICS.has(row.metric)
        ? (row.metric as "views" | "plays" | "likes")
        : null;
    const published =
      typeof row.published === "string" && /^\d{4}-\d{2}-\d{2}T/.test(row.published)
        ? row.published
        : null;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({
      url,
      title,
      ...(body ? { body } : {}),
      ...(author ? { author } : {}),
      ...(score !== undefined ? { score } : {}),
      ...(views !== undefined ? { views } : {}),
      ...(metric ? { metric } : {}),
      ...(published ? { published } : {}),
    });
  }
  return { ok: true, items };
}

/** Bounded receipt identifier: opaque, idempotent, never a path or secret. */
export function normalizeReceiptId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const receipt = value.trim();
  if (!receipt || receipt.length > MAX.receipt) return null;
  return /^[A-Za-z0-9._:-]+$/.test(receipt) ? receipt : null;
}

/** Stable digest of the normalized payload; identical replays reuse it. */
export function digestOf(request: CompletionRequest): string {
  const normalized = request.items
    .map((item) => ({
      url: item.url,
      title: item.title ?? "",
      body: item.body ?? "",
      author: item.author ?? "",
      score: item.score ?? 0,
      views: item.views ?? null,
      metric: item.metric ?? null,
      published: item.published ?? null,
    }))
    .sort((left, right) => left.url.localeCompare(right.url));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function completionBodyBytes(items: unknown): number {
  return Buffer.byteLength(JSON.stringify(items ?? []), "utf8");
}

export type CompletionStore = {
  jobs: Map<number, Record<string, unknown>>;
  devices: Map<string, { revoked: boolean }>;
  receipts: Map<string, { digest: string; inserted: number }>;
  items: Array<Record<string, unknown>>;
};

export type CompletionResult =
  | { ok: true; receiptId: string; inserted: number; replay: boolean }
  | { ok: false; reason: string };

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
  if (job.device_id !== request.deviceId) return { ok: false, reason: "device" };
  if (job.attempt_id !== request.attemptId) return { ok: false, reason: "attempt" };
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
  if (job.cancel_requested) return { ok: false, reason: "cancelled" };
  if (store.devices.get(request.deviceId)?.revoked) return { ok: false, reason: "revoked" };
  if (typeof job.lease_until === "string" && now >= Date.parse(job.lease_until)) {
    return { ok: false, reason: "lease" };
  }
  if (job.status !== "running") return { ok: false, reason: "status" };

  store.items.push(
    ...request.items.map((item) => ({
      ...item,
      workspace_id: job.workspace_id,
      job_id: job.id,
      source: request.source,
    })),
  );
  store.receipts.set(request.receiptId, { digest, inserted: request.items.length });
  job.status = "done";
  job.finished_at = new Date(now).toISOString();
  return { ok: true, receiptId: request.receiptId, inserted: request.items.length, replay: false };
}
