import "server-only";

import { getWorkspaceContext } from "@/lib/workspaces/context";

/**
 * Workspace id for scoped reads, or null when the feature flag is off (legacy owner mode).
 * Fail closed when the flag is on but the account has no workspace.
 */
export async function activeWorkspaceId(): Promise<string | null> {
  const context = await getWorkspaceContext();
  if (!context.enabled) return null;
  if (!context.workspace) throw new Error("workspace context missing");
  return context.workspace.workspaceId;
}
