import { getSourceStatus } from "@/lib/data/items-query";
import { summarizeSourceHealth } from "@/lib/data/overview-pulse-core";
import { itemsTable } from "@/lib/data/read-tables";
import { slimFeedbackJob } from "@/lib/job-feedback";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isWritable } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

/** Workspace-wide latest saved timestamp, explicitly scoped to the requested workspace. */
async function latestSavedAt(workspaceId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from(itemsTable())
    .select("created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`latest_save: ${error.message}`);
  return (data as { created_at?: string } | null)?.created_at ?? null;
}

/**
 * Exact count of active records saved inside the rolling window for one workspace.
 * A failed or null count returns null so the client never presents it as a zero count.
 */
async function countSavedItems(
  workspaceId: string,
  sinceIso: string,
  untilIso: string,
  adsOnly = false,
): Promise<number | null> {
  let query = supabaseAdmin()
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .is("archived_at", null)
    .gte("created_at", sinceIso)
    .lte("created_at", untilIso);
  if (adsOnly) query = query.in("source", ["fbads", "ttads"]);
  const { count, error } = await query;
  if (error || count === null) return null;
  return count;
}

/** Read-only active-job lookup for polling; recovery updates stay outside this endpoint. */
async function readActiveJob(workspaceId: string): Promise<unknown | null> {
  const { data, error } = await supabaseAdmin()
    .from("jobs")
    .select("id,kind,status,progress,total,error,payload,execution_target")
    .eq("workspace_id", workspaceId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`active_job: ${error.message}`);
  return data;
}

export async function GET(request: Request) {
  try {
    const expectedWorkspaceId = new URL(request.url).searchParams.get("workspaceId");
    if (!expectedWorkspaceId) {
      return Response.json(
        { error: "workspace_scope_required" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) {
      return Response.json(
        { error: "workspace_unavailable" },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    if (expectedWorkspaceId !== workspaceId) {
      return Response.json(
        { error: "workspace_scope_mismatch" },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const writable = isWritable();
    const now = Date.now();
    const sinceIso = new Date(now - DAY_MS).toISOString();
    const untilIso = new Date(now).toISOString();
    const [latestSave, newItems24h, newAds24h, statuses, job] = await Promise.all([
      latestSavedAt(workspaceId)
        .then((at) => ({ at }))
        .catch(() => null),
      countSavedItems(workspaceId, sinceIso, untilIso).catch(() => null),
      countSavedItems(workspaceId, sinceIso, untilIso, true).catch(() => null),
      getSourceStatus().catch(() => ({})),
      writable ? readActiveJob(workspaceId).catch(() => null) : Promise.resolve(null),
    ]);

    return Response.json(
      {
        checkedAt: new Date().toISOString(),
        ...(latestSave ? { latestAt: latestSave.at } : {}),
        ...(newItems24h === null ? {} : { newItems24h }),
        ...(newAds24h === null ? {} : { newAds24h }),
        activeJob: slimFeedbackJob(job),
        sourceHealth: summarizeSourceHealth(statuses),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return Response.json(
      { error: "pulse_unavailable" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
