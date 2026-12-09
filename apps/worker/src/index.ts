/**
 * Local Playwright worker — polls Supabase `jobs` and drives the local collector
 * (`python backend/server.py` on 127.0.0.1:8000). Results are written by server.py to Supabase.
 *
 * Run: node --env-file=../../.env.local dist/index.js
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_USER_ID, LOCAL_API.
 *
 * Local public Ads mode is explicit: WORKER_LOCAL_ADS=1 plus the exact
 * WORKER_WORKSPACE_ID. It claims and recovers only marker-tagged `fetch` jobs in
 * that workspace. Without the flag, legacy `execution_target=server` fetch jobs
 * keep working and marker-tagged local jobs are excluded from claims and lease
 * recovery. Local mode also skips the global `worker_status` heartbeat: that
 * single row cannot describe a workspace-local worker.
 */
import * as os from "node:os";

import { ensureOk } from "./ensure-ok.js";
import { type JobLike, runJob } from "./job-runner.js";

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const USER_ID = process.env.SUPABASE_USER_ID ?? "";
const API = (process.env.LOCAL_API ?? "http://127.0.0.1:8000").replace(/\/$/, "");

function positiveEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const POLL_MS = positiveEnv("WORKER_POLL_MS", 3000);
const LEASE_MS = positiveEnv("WORKER_LEASE_MS", 3_600_000);
const MAX_ATTEMPTS = positiveEnv("WORKER_MAX_ATTEMPTS", 3);
const WORKER_ID = `${process.env.COMPUTERNAME || os.hostname()}-${process.pid}`;
const LOCAL_ADS = process.env.WORKER_LOCAL_ADS === "1";
const LOCAL_ADS_WORKSPACE_ID = (process.env.WORKER_WORKSPACE_ID ?? "").trim();
const LOCAL_ADS_MARKER = "local_public_ads";
const LOCAL_ADS_MARKER_PATH = `payload->>${LOCAL_ADS_MARKER}`;

type Job = JobLike & {
  attempts?: number;
  workspace_id?: string | null;
  payload: {
    q?: string;
    sources?: string[];
    mode?: string;
    max_age_days?: number;
    profile_id?: string;
    connector_id?: string;
    scope?: { keyword?: string };
    dry_run?: boolean;
    max_records?: number;
    local_public_ads?: boolean;
  };
};

function headers(extra: Record<string, string> = {}) {
  return {
    apikey: KEY,
    Authorization: `Bearer ${KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

type JobScope = {
  userId: string;
  localAds: boolean;
  workspaceId: string;
};

/**
 * PostgREST filters shared by queue reads, claims, and expired-lease recovery.
 *
 * A legacy payload has no marker, so `payload->>local_public_ads` is SQL NULL there.
 * `neq.true` alone would drop those rows; match `is.null` explicitly to keep them.
 */
export function jobScopeParams({ userId, localAds, workspaceId }: JobScope): URLSearchParams {
  if (!userId) throw new Error("SUPABASE_USER_ID is required");
  const workspace = workspaceId.trim();
  if (localAds && !workspace)
    throw new Error("local Ads mode requires an exact WORKER_WORKSPACE_ID");

  const params = new URLSearchParams();
  params.set("user_id", `eq.${userId}`);
  params.set("execution_target", "eq.server");
  if (localAds) {
    params.set("workspace_id", `eq.${workspace}`);
    params.set(LOCAL_ADS_MARKER_PATH, "eq.true");
  } else {
    params.set("or", `(${LOCAL_ADS_MARKER_PATH}.is.null,${LOCAL_ADS_MARKER_PATH}.neq.true)`);
  }
  return params;
}

function scopedParams(filters: Record<string, string> = {}): URLSearchParams {
  const params = new URLSearchParams(filters);
  // This worker owns fetch jobs only; collect and refresh jobs are out of scope.
  params.set("kind", "eq.fetch");
  for (const [key, value] of jobScopeParams({
    userId: USER_ID,
    localAds: LOCAL_ADS,
    workspaceId: LOCAL_ADS_WORKSPACE_ID,
  })) {
    params.set(key, value);
  }
  return params;
}

function jobsUrl(params: URLSearchParams): string {
  return `${SUPABASE_URL}/rest/v1/jobs?${params.toString()}`;
}

/**
 * Global runtime heartbeat (`worker_status` id=1). It cannot describe a
 * workspace-local worker, so local mode never writes it and never starts the
 * periodic timer below.
 */
async function heartbeat(): Promise<void> {
  const response = await fetchWithTimeout(
    `${SUPABASE_URL}/rest/v1/worker_status`,
    {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates" }),
      body: JSON.stringify({
        id: 1,
        last_seen: new Date().toISOString(),
        note: "node",
      }),
    },
    15_000,
  );
  await ensureOk(response);
}

async function claim(): Promise<Job | null> {
  const now = new Date().toISOString();
  const expired = scopedParams({
    status: "eq.running",
    lease_until: `lt.${now}`,
  });

  // Exhausted leases fail instead of being requeued forever.
  const exhausted = new URLSearchParams(expired);
  exhausted.set("attempts", `gte.${MAX_ATTEMPTS}`);
  const exhaustedResponse = await fetchWithTimeout(
    jobsUrl(exhausted),
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({
        status: "error",
        error: `lease expired after ${MAX_ATTEMPTS} attempts`,
        finished_at: now,
        lease_owner: null,
        lease_until: null,
      }),
    },
    15_000,
  );
  await ensureOk(exhaustedResponse);

  const recovered = await fetchWithTimeout(
    jobsUrl(expired),
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status: "queued", lease_owner: null, lease_until: null }),
    },
    15_000,
  );
  await ensureOk(recovered);

  // This worker pins kind=fetch so collect and refresh jobs are never claimed or recovered.
  const list = await fetchWithTimeout(
    jobsUrl(
      scopedParams({
        status: "eq.queued",
        order: "created_at",
        limit: "1",
        select: "id,kind,payload,attempts,workspace_id",
      }),
    ),
    {
      headers: headers(),
    },
    15_000,
  );
  await ensureOk(list);
  const rows = (await list.json()) as Job[];
  const job = rows[0];
  if (!job) return null;

  const claimed = await fetchWithTimeout(
    jobsUrl(
      scopedParams({
        id: `eq.${job.id}`,
        status: "eq.queued",
      }),
    ),
    {
      method: "PATCH",
      headers: headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        status: "running",
        started_at: now,
        user_id: USER_ID,
        lease_owner: WORKER_ID,
        lease_until: new Date(Date.now() + LEASE_MS).toISOString(),
        attempts: (job.attempts ?? 0) + 1,
      }),
    },
    15_000,
  );
  await ensureOk(claimed);
  const updated = (await claimed.json()) as Job[];
  return updated[0] ?? null;
}

async function patch(id: number, body: Record<string, unknown>): Promise<void> {
  // Lease-guarded: a worker whose lease lapsed (re-queried by the recovery sweep or claimed
  // again) must not overwrite the outcome of the new owner.
  const response = await fetchWithTimeout(
    `${SUPABASE_URL}/rest/v1/jobs?id=eq.${id}&lease_owner=eq.${encodeURIComponent(WORKER_ID)}`,
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(body),
    },
    15_000,
  );
  await ensureOk(response);
}

/**
 * Collections are manual-only by owner decision (2026-11-14): this worker never creates
 * jobs or fetches on a timer. Jobs come from the UI or an explicit script.
 */
async function tick(): Promise<void> {
  // The one global heartbeat row cannot describe a workspace-local worker, so local
  // mode leaves worker_status untouched for the whole run.
  if (!LOCAL_ADS) await heartbeat();
  const job = await claim();
  if (!job) return;

  const check = await fetchWithTimeout(
    `${SUPABASE_URL}/rest/v1/jobs?id=eq.${job.id}&select=cancel_requested`,
    { headers: headers() },
    15_000,
  );
  await ensureOk(check);
  const checked: unknown = await check.json();
  const rows = Array.isArray(checked) ? checked : [];
  const [row] = rows as { cancel_requested?: boolean }[];
  if (row?.cancel_requested) {
    await patch(job.id, {
      status: "cancelled",
      finished_at: new Date().toISOString(),
      lease_owner: null,
      lease_until: null,
    });
    return;
  }

  const heartbeatTimer = LOCAL_ADS
    ? null
    : setInterval(() => {
        void heartbeat().catch((err: unknown) => {
          console.error("heartbeat failed:", err instanceof Error ? err.message : err);
        });
      }, 15_000);
  try {
    await runJob(job, job.attempts ?? 1, {
      fetch,
      patch,
      api: API,
      maxAttempts: MAX_ATTEMPTS,
    });
  } finally {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
  }
}

let stopping = false;
let wake: (() => void) | null = null;

function stop(signal: string): void {
  if (stopping) return;
  stopping = true;
  console.log(`received ${signal}; finishing the current job then exiting`);
  wake?.();
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      wake = null;
      resolve();
    }, ms);
    wake = () => {
      clearTimeout(timer);
      wake = null;
      resolve();
    };
  });
}

async function main(): Promise<void> {
  if (!SUPABASE_URL || !KEY || !USER_ID) {
    console.error("missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_USER_ID");
    process.exit(1);
  }
  if (LOCAL_ADS && !LOCAL_ADS_WORKSPACE_ID) {
    console.error("WORKER_LOCAL_ADS=1 requires an exact WORKER_WORKSPACE_ID");
    process.exit(1);
  }
  console.log(
    LOCAL_ADS
      ? `local Ads worker polling every ${POLL_MS}ms; workspace-scoped; global heartbeat disabled; collector at ${API}`
      : `worker polling every ${POLL_MS}ms; legacy fetch jobs; collector at ${API}`,
  );
  while (!stopping) {
    try {
      await tick();
    } catch (err) {
      console.error("tick failed:", err instanceof Error ? err.message : err);
    }
    if (!stopping) await sleep(POLL_MS);
  }
  console.log("worker stopped");
}

void main();
