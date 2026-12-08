import "server-only";

import { getQuotaBytes } from "@/lib/ai/store";
import type { WorkspaceUsage } from "@/lib/data/usage-format";
import { supabaseAdmin } from "@/lib/supabase/server";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type { WorkspaceUsage };

export type UsageRead =
  | { status: "ok"; value: WorkspaceUsage }
  | { status: "empty" }
  | { status: "error" };

/**
 * This workspace's database footprint for the topbar usage bar.
 * Reads the read-only workspace_usage RPC scoped to the verified active workspace.
 * Never throws: callers render nothing when unavailable.
 */
export async function getWorkspaceUsage(): Promise<WorkspaceUsage | null> {
  const result = await readWorkspaceUsage();
  return result.status === "ok" ? result.value : null;
}

/** Typed usage read: absence and RPC failure stay distinguishable. */
export async function readWorkspaceUsage(): Promise<UsageRead> {
  let workspaceId: string | null = null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    return { status: "error" };
  }
  if (!workspaceId) return { status: "empty" };
  try {
    const { data, error } = await supabaseAdmin().rpc("workspace_usage", {
      p_workspace: workspaceId,
    });
    if (error) return { status: "error" };
    if (!data) return { status: "empty" };
    const bytes = Number((data as { bytes?: unknown })?.bytes);
    const total = Number((data as { total?: unknown })?.total);
    if (!Number.isFinite(bytes) || !Number.isFinite(total) || total <= 0) {
      return { status: "empty" };
    }
    return {
      status: "ok",
      value: {
        bytes: Math.max(0, bytes),
        total,
        maxBytes: await getQuotaBytes(),
      },
    };
  } catch {
    return { status: "error" };
  }
}
