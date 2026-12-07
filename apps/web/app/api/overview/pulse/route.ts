import { latestItemAt } from "@/lib/data/freshness";
import { getSourceStatus } from "@/lib/data/items-query";
import { getActiveJob, getQueueActivity } from "@/lib/data/jobs";
import { computeNextScheduledScan, summarizeSourceHealth } from "@/lib/data/overview-pulse-core";
import { itemsTable } from "@/lib/data/read-tables";
import { slimFeedbackJob } from "@/lib/job-feedback";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isWritable } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

async function countActiveItems(workspaceId: string | null): Promise<number> {
  let query = supabaseAdmin()
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .is("archived_at", null);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { count, error } = await query;
  if (error) return 0;
  return count ?? 0;
}

export async function GET() {
  try {
    const workspaceId = await activeWorkspaceId();
    const writable = isWritable();
    const [latestAt, totalItems, statuses, job, activity] = await Promise.all([
      latestItemAt().catch(() => null),
      countActiveItems(workspaceId).catch(() => 0),
      getSourceStatus().catch(() => ({})),
      writable ? getActiveJob().catch(() => null) : Promise.resolve(null),
      writable ? getQueueActivity().catch(() => null) : Promise.resolve(null),
    ]);

    return Response.json(
      {
        checkedAt: new Date().toISOString(),
        latestAt,
        totalItems,
        activeJob: slimFeedbackJob(job),
        queueActivity: activity,
        sourceHealth: summarizeSourceHealth(statuses),
        nextScan: computeNextScheduledScan(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "pulse_unavailable" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
