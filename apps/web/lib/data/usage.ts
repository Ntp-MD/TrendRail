import "server-only";

import { getQuotaBytes } from "@/lib/ai/store";
import { MOCK_USAGE, type WorkspaceUsage } from "@/lib/data/usage-format";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type { WorkspaceUsage };

/**
 * This workspace's database footprint for the topbar usage bar.
 * Mockup serves the fixture (no Supabase); prod reads the read-only
 * workspace_usage RPC scoped to the verified active workspace.
 * Never throws: callers render nothing when unavailable.
 */
export async function getWorkspaceUsage(): Promise<WorkspaceUsage | null> {
  if (appVariant() === "mockup") {
    const { MOCK_QUOTA } = await import("@/lib/mock/fixtures");
    return { ...MOCK_USAGE, maxBytes: MOCK_QUOTA.maxBytes };
  }
  let workspaceId: string | null = null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    return null;
  }
  if (!workspaceId) return null;
  try {
    const { data, error } = await supabaseAdmin().rpc("workspace_usage", {
      p_workspace: workspaceId,
    });
    if (error || !data) return null;
    const bytes = Number((data as { bytes?: unknown })?.bytes);
    const total = Number((data as { total?: unknown })?.total);
    if (!Number.isFinite(bytes) || !Number.isFinite(total) || total <= 0) return null;
    return { bytes: Math.max(0, bytes), total, maxBytes: await getQuotaBytes() };
  } catch {
    return null;
  }
}
