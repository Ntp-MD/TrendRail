import "server-only";

import { MOCK_JOBS, MOCK_QUEUED_JOB, MOCK_STALE_JOB } from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type FetchPayload = {
  q?: string;
  profile_id?: string;
  sources?: string[];
  mode?: string;
  max_age_days?: number;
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
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) throw new Error("SUPABASE_USER_ID missing");

  const workspaceId = await activeWorkspaceId();
  const client = supabaseAdmin();
  const { data, error } = workspaceId
    ? await client
        .from("jobs")
        .insert({ user_id: userId, kind, payload, workspace_id: workspaceId })
        .select("id")
        .single()
    : await client.from("jobs").insert({ user_id: userId, kind, payload }).select("id").single();
  if (error) throw new Error(error.message);
  return Number((data as { id: number }).id);
}

export type JobSummary = {
  id: number;
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  payload: { q?: string; keyword?: string } | null;
};

/** One heartbeat freshness window shared by the overlay and the queue health read. */
const WORKER_FRESH_MS = 30_000;
function isWorkerOnline(lastSeen: string | null): boolean {
  return Boolean(lastSeen && Date.now() - Date.parse(lastSeen) < WORKER_FRESH_MS);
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
      "id,kind,status,progress,total,error,payload,created_at,started_at,finished_at,lease_until,cancel_requested",
    )
    .eq("id", id);
  if (workspaceId) jobQuery = jobQuery.eq("workspace_id", workspaceId);
  const [{ data, error }, worker] = await Promise.all([
    jobQuery.maybeSingle(),
    db.from("worker_status").select("last_seen").eq("id", 1).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);

  const lastSeen = (worker.data as { last_seen?: string } | null)?.last_seen ?? null;
  return {
    job: data,
    worker: {
      lastSeen,
      online: isWorkerOnline(lastSeen),
    },
  };
}

/** Worker presence for the queue; reuses the freshness window in getJob. */
export async function getQueueHealth(): Promise<{ online: boolean; lastSeen: string | null }> {
  // Mockup: no jobs table and no worker, so the queue is always offline.
  if (appVariant() === "mockup") return { online: false, lastSeen: null };
  const { data, error } = await supabaseAdmin()
    .from("worker_status")
    .select("last_seen")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const lastSeen = (data as { last_seen?: string } | null)?.last_seen ?? null;
  return {
    lastSeen,
    online: isWorkerOnline(lastSeen),
  };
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
    .select("id,kind,status,progress,total,error,payload")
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
  kind: string;
  status: string;
  progress: number;
  total: number;
  error: string | null;
  created_at: string;
  cancel_requested: boolean;
  lease_until: string | null;
};

export async function listRecentJobs(limit = 5): Promise<RecentJob[]> {
  // Mockup: serve fixture jobs, no Supabase. The stale row exercises Discard.
  if (appVariant() === "mockup")
    return [MOCK_STALE_JOB, MOCK_QUEUED_JOB, ...MOCK_JOBS].slice(0, limit) as RecentJob[];
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) return [];
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin()
    .from("jobs")
    .select("id,kind,status,progress,total,error,created_at,cancel_requested,lease_until")
    .order("created_at", { ascending: false })
    .limit(limit);
  query = workspaceId ? query.eq("workspace_id", workspaceId) : query.eq("user_id", userId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as RecentJob[];
}
