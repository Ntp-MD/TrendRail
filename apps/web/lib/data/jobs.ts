import "server-only";

import type { SourceState } from "@/lib/agent/source-state";
import { bangkokDayStart, dailyJobNumbers } from "@/lib/job-feedback";
import {
  MOCK_FINISHED_PROFILE_JOB,
  MOCK_JOBS,
  MOCK_QUEUED_JOB,
  MOCK_RUNNING_JOB,
  MOCK_STALE_JOB,
} from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, requireActorId, writeScope } from "@/lib/workspaces/scoped";

export type FetchPayload = {
  q?: string;
  profile_id?: string;
  sources?: string[];
  mode?: string;
  max_age_days?: number;
  execution_target?: "server" | "device" | "hosted";
  device_id?: string | null;
};

export type CollectPayload = {
  connector_id: string;
  scope: { keyword: string };
  mode?: string;
  dry_run?: boolean;
  max_records?: number;
};

export async function createFetchJob(payload: FetchPayload): Promise<number> {
  return createJob("fetch", payload);
}

export async function createRefreshJob(payload: FetchPayload): Promise<number> {
  return createJob("refresh_views", payload);
}

export async function createCollectJob(payload: CollectPayload): Promise<number> {
  return createJob("collect", payload);
}

async function createJob(
  kind: "fetch" | "refresh_views" | "collect",
  payload: Record<string, unknown>,
): Promise<number> {
  if (payload.execution_target === "hosted") {
    const [{ workspaceId, ownerId }, actorId] = await Promise.all([writeScope(), requireActorId()]);
    if (!workspaceId) throw new Error("Hosted collection needs a workspace");
    const client = supabaseAdmin();
    const now = new Date();
    const { error: recoveryError } = await client
      .from("jobs")
      .update({
        status: "error",
        error: "Hosted collection timed out; run the search again.",
        finished_at: now.toISOString(),
        lease_owner: null,
        lease_until: null,
      })
      .eq("workspace_id", workspaceId)
      .eq("execution_target", "hosted")
      .or(
        `and(status.eq.queued,created_at.lt.${new Date(now.getTime() - 60_000).toISOString()}),and(status.eq.running,lease_until.lt.${now.toISOString()})`,
      );
    if (recoveryError) throw new Error(recoveryError.message);
    const { data, error } = await client
      .from("jobs")
      .insert({
        user_id: ownerId,
        requested_by: actorId,
        workspace_id: workspaceId,
        execution_target: "hosted",
        kind,
        payload,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return Number(data.id);
  }
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) throw new Error("SUPABASE_USER_ID missing");

  const workspaceId = await activeWorkspaceId();
  const client = supabaseAdmin();
  const { data, error } = workspaceId
    ? await client
        .from("jobs")
        .insert({
          user_id: userId,
          requested_by: userId,
          execution_target: payload.execution_target ?? "server",
          device_id: payload.device_id ?? null,
          kind,
          payload,
          workspace_id: workspaceId,
        })
        .select("id")
        .single()
    : await client
        .from("jobs")
        .insert({
          user_id: userId,
          requested_by: userId,
          execution_target: payload.execution_target ?? "server",
          device_id: payload.device_id ?? null,
          kind,
          payload,
        })
        .select("id")
        .single();
  if (error) throw new Error(error.message);
  return Number((data as { id: number }).id);
}

export type JobSummary = {
  id: number;
  execution_target?: "server" | "device" | "hosted";
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  payload: { q?: string; keyword?: string } | null;
};

/** One heartbeat freshness window shared by the overlay and the queue health read. */
export const WORKER_FRESH_MS = 30_000;

export type WorkerId = 1 | 2;
export type WorkerLiveness = {
  id: WorkerId;
  name: "node" | "python";
  lastSeen: string | null;
  online: boolean;
};
export type WorkerProgress = {
  lastJobId: number | null;
  lastJobKind: string | null;
  lastJobAt: string | null;
  lastJobStatus: string | null;
};
export type QueueHealth = {
  workers: WorkerLiveness[];
  online: boolean;
  lastSeen: string | null;
  progress: WorkerProgress;
};

const EMPTY_PROGRESS: WorkerProgress = {
  lastJobId: null,
  lastJobKind: null,
  lastJobAt: null,
  lastJobStatus: null,
};

function isWorkerOnline(lastSeen: string | null, now: number): boolean {
  return Boolean(lastSeen && now - Date.parse(lastSeen) < WORKER_FRESH_MS);
}

/** Pure: judge each worker from its own row; the aggregate is "any worker online". */
export function deriveQueueHealth(
  rows: Array<{ id: number; last_seen: string | null; note?: string | null }>,
  progress: WorkerProgress,
  now: number,
): QueueHealth {
  const workers: WorkerLiveness[] = ([1, 2] as const).map((id) => {
    const row = rows.find((entry) => entry.id === id);
    const lastSeen = row?.last_seen ?? null;
    return {
      id,
      name: id === 1 ? "node" : "python",
      lastSeen,
      online: isWorkerOnline(lastSeen, now),
    };
  });
  const lastSeen =
    workers
      .map((worker) => worker.lastSeen)
      .filter((value): value is string => Boolean(value))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  return {
    workers,
    online: workers.some((worker) => worker.online),
    lastSeen,
    progress,
  };
}

export async function getJob(id: number) {
  // Mockup: no jobs table and no worker; the client polls /api/jobs/* which redirects
  // to / on mockup, so this only runs as defense-in-depth.
  if (appVariant() === "mockup") {
    return { job: null, worker: { lastSeen: null, online: false } };
  }
  const db = supabaseAdmin();
  const workspaceId = await activeWorkspaceId();
  let jobQuery = db
    .from("jobs")
    .select(
      "id,kind,status,progress,total,error,payload,execution_target,created_at,started_at,finished_at,lease_until,cancel_requested",
    )
    .eq("id", id);
  if (workspaceId) jobQuery = jobQuery.eq("workspace_id", workspaceId);
  const [{ data, error }, workerRows] = await Promise.all([
    jobQuery.maybeSingle(),
    db.from("worker_status").select("id,last_seen,note"),
  ]);
  if (error) throw new Error(error.message);

  const rows = (workerRows.data ?? []) as Array<{
    id: number;
    last_seen: string | null;
    note?: string | null;
  }>;
  const health = deriveQueueHealth(rows, EMPTY_PROGRESS, Date.now());
  return {
    job: data,
    worker: {
      lastSeen: health.lastSeen,
      online: workerRows.error ? null : health.online,
    },
  };
}

/** Newest job a worker actually started, scoped exactly like getActiveJob. */
export async function getWorkerProgress(): Promise<WorkerProgress> {
  if (appVariant() === "mockup") return EMPTY_PROGRESS;
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) return EMPTY_PROGRESS;
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin()
    .from("jobs")
    .select("id,kind,status,started_at")
    .in("status", ["done", "error", "running"])
    .not("started_at", "is", null)
    .order("started_at", { ascending: false })
    .limit(1);
  query = workspaceId ? query.eq("workspace_id", workspaceId) : query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as {
    id: number;
    kind: string;
    status: string;
    started_at: string | null;
  } | null;
  if (!row?.started_at) return EMPTY_PROGRESS;
  return {
    lastJobId: row.id,
    lastJobKind: row.kind,
    lastJobAt: row.started_at,
    lastJobStatus: row.status,
  };
}

/** Worker presence for the queue; reuses the freshness window in getJob. */
export async function getQueueHealth(): Promise<QueueHealth> {
  // Mockup: no jobs table and no worker, so the queue is always offline.
  if (appVariant() === "mockup") {
    return { workers: [], online: false, lastSeen: null, progress: EMPTY_PROGRESS };
  }
  const [{ data, error }, progress] = await Promise.all([
    supabaseAdmin().from("worker_status").select("id,last_seen,note"),
    getWorkerProgress(),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
    id: number;
    last_seen: string | null;
    note?: string | null;
  }>;
  return deriveQueueHealth(rows, progress, Date.now());
}

/** The first descending status is "running" if any active job has been claimed. */
export async function getQueueActivity() {
  if (appVariant() !== "prod") return null;
  const workspaceId = await activeWorkspaceId();
  if (!workspaceId) return null;
  const { count, data, error } = await supabaseAdmin()
    .from("jobs")
    .select("status", { count: "exact" })
    .eq("workspace_id", workspaceId)
    .in("status", ["queued", "running"])
    .order("status", { ascending: false })
    .limit(1);
  if (error || count === null) return null;
  return { count, running: data?.[0]?.status === "running" };
}

/** Oldest queued/running job in the active workspace for the shell indicator. */
export async function getActiveJob(): Promise<JobSummary | null> {
  // Mockup: no jobs on a read-only demo; the indicator stays hidden.
  if (appVariant() === "mockup") return null;
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) return null;
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin()
    .from("jobs")
    .select("id,kind,status,progress,total,error,payload,execution_target")
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: true })
    .limit(1);
  query = workspaceId ? query.eq("workspace_id", workspaceId) : query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  return data as JobSummary;
}

export type RecentJob = {
  id: number;
  /** Older same-day jobs in this scope. Only the earliest visible row of a day needs it. */
  precedingDayJobs?: number;
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  created_at: string;
  cancel_requested: boolean;
  lease_until: string | null;
  execution_target?: "server" | "device" | "hosted";
  device_id?: string | null;
  /** Machine-readable interruption reason written by the server (never raw provider text). */
  error_reason?: string | null;
  /** Assigned device snapshot attached by the page from the verified device list. */
  device?: JobDevice | null;
  /** Why a queued device job is not running yet; derived with the helper below. */
  device_wait?: DeviceWaitReason | null;
  payload: {
    perSource?: Record<
      string,
      {
        source: string;
        status: string;
        startedAt: string | null;
        finishedAt: string | null;
        done?: number;
        total?: number;
        items?: number;
        error?: string | null;
      }
    >;
    q?: string;
    keyword?: string;
    sources?: string[];
    profile_id?: string;
    execution_target?: "server" | "device";
    device_id?: string | null;
  } | null;
};

export type JobDeviceSource = {
  source: string;
  state: SourceState;
  reasonCode: string;
};

/** The only heartbeat that matters for a device job: the assigned device's own row. */
export type JobDevice = {
  id: string;
  label: string;
  paused: boolean;
  revoked: boolean;
  lastSeenAt: string | null;
  sources: JobDeviceSource[];
};

export type DevicePhase = "revoked" | "paused" | "online" | "offline";

export type DeviceWaitReason =
  | "offline"
  | "paused"
  | "revoked"
  | "login_required"
  | "challenge"
  | "unsupported";

/** Device heartbeat interval is 15s; the UI shows offline after 60s without one. */
export const DEVICE_FRESH_MS = 60_000;

/** Pure: online only while the device's own heartbeat is fresh. */
export function isDeviceOnline(lastSeenAt: string | null, now: number): boolean {
  if (!lastSeenAt) return false;
  const seen = Date.parse(lastSeenAt);
  if (!Number.isFinite(seen)) return false;
  return now - seen <= DEVICE_FRESH_MS;
}

/** Pure: revoked and paused win over heartbeat freshness; only a fresh heartbeat is online. */
export function devicePhase(
  device: Pick<JobDevice, "revoked" | "paused" | "lastSeenAt">,
  now: number,
): DevicePhase {
  if (device.revoked) return "revoked";
  if (device.paused) return "paused";
  return isDeviceOnline(device.lastSeenAt, now) ? "online" : "offline";
}

/**
 * Pure: why a queued device job is still waiting. The owner worker heartbeat is never
 * consulted — an offline assigned device is a waiting job, not a running one. A
 * `null` result means the device looks ready and the agent simply has not claimed it yet.
 */
export function deviceWaitReason(
  job: Pick<RecentJob, "status" | "execution_target" | "device">,
  now: number = Date.now(),
): DeviceWaitReason | null {
  if (job.status !== "queued" || job.execution_target !== "device") return null;
  const device = job.device;
  if (!device) return "offline";
  if (device.revoked) return "revoked";
  if (device.paused) return "paused";
  if (!isDeviceOnline(device.lastSeenAt, now)) return "offline";
  const blocked = device.sources.find(
    (source) =>
      source.state === "login_required" ||
      source.state === "challenge" ||
      source.state === "unsupported",
  );
  return (blocked?.state as DeviceWaitReason | undefined) ?? null;
}

export async function listRecentJobs(limit = 5): Promise<RecentJob[]> {
  // Mockup: serve server-job fixtures only, with no Supabase or device agent preview.
  if (appVariant() === "mockup") {
    const fixtures = [
      MOCK_FINISHED_PROFILE_JOB,
      MOCK_RUNNING_JOB,
      MOCK_STALE_JOB,
      MOCK_QUEUED_JOB,
      ...MOCK_JOBS,
    ] as RecentJob[];
    const dailyNumbers = dailyJobNumbers(fixtures);
    return fixtures.slice(0, limit).map((job) => ({
      ...job,
      precedingDayJobs: (dailyNumbers.get(job.id) ?? 1) - 1,
    }));
  }
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) return [];
  const workspaceId = await activeWorkspaceId();
  const client = supabaseAdmin();
  const scopeColumn = workspaceId ? "workspace_id" : "user_id";
  const scopeId = workspaceId ?? userId;
  const { data, error } = await client
    .from("jobs")
    .select(
      "id,kind,status,progress,total,error,created_at,cancel_requested,lease_until,payload,execution_target,device_id,error_reason",
    )
    .eq(scopeColumn, scopeId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const jobs = (data ?? []) as RecentJob[];
  const oldest = jobs.at(-1);
  if (jobs.length < limit || !oldest || !Number.isFinite(Date.parse(oldest.created_at)))
    return jobs;

  // Only the oldest displayed day can extend past the window. Count its earlier
  // rows in the same scope, using PostgreSQL's full timestamp precision and id tie-break.
  const { count, error: countError } = await client
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq(scopeColumn, scopeId)
    .gte("created_at", bangkokDayStart(Date.parse(oldest.created_at)))
    .or(
      `created_at.lt.${oldest.created_at},and(created_at.eq.${oldest.created_at},id.lt.${oldest.id})`,
    );
  if (countError || typeof count !== "number")
    throw new Error(countError?.message ?? "Job count unavailable");
  oldest.precedingDayJobs = count;
  return jobs;
}
