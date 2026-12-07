/**
 * Local Playwright worker — polls Supabase `jobs` and drives the local collector
 * (`python backend/server.py` on 127.0.0.1:8000). Results are written by server.py to Supabase.
 *
 * Run: node --env-file=../../.env.local dist/index.js
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_USER_ID, LOCAL_API.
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
  const expired = `${SUPABASE_URL}/rest/v1/jobs?status=eq.running&kind=neq.collect&lease_until=lt.${encodeURIComponent(now)}&user_id=eq.${USER_ID}&execution_target=eq.server`;

  // Exhausted leases fail instead of being requeued forever.
  const exhausted = await fetchWithTimeout(
    `${expired}&attempts=gte.${MAX_ATTEMPTS}`,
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
  await ensureOk(exhausted);

  const recovered = await fetchWithTimeout(
    expired,
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status: "queued", lease_owner: null, lease_until: null }),
    },
    15_000,
  );
  await ensureOk(recovered);

  // `collect` jobs belong to the Python collector worker (backend/collectors/worker.py);
  // this worker keeps the legacy fetch and refresh jobs.
  const list = await fetchWithTimeout(
    `${SUPABASE_URL}/rest/v1/jobs?status=eq.queued&kind=neq.collect&user_id=eq.${USER_ID}&execution_target=eq.server&order=created_at&limit=1&select=id,kind,payload,attempts,workspace_id`,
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
    `${SUPABASE_URL}/rest/v1/jobs?id=eq.${job.id}&status=eq.queued&kind=neq.collect&user_id=eq.${USER_ID}&execution_target=eq.server`,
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
  await heartbeat();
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

  const heartbeatTimer = setInterval(() => {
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
    clearInterval(heartbeatTimer);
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
  console.log(`worker polling every ${POLL_MS}ms; collector at ${API}`);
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
