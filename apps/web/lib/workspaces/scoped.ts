import "server-only";

import { getOpenWorkspace, getWorkspaceContext } from "@/lib/workspaces/context";
import { can, type WorkspacePermission } from "@/lib/workspaces/permissions";

/**
 * Workspace id for scoped reads, or null when the feature flag is off (legacy owner mode).
 * Fail closed when the flag is on but the account has no workspace. Open access shares
 * the owner's workspace so every visitor reads the same scope.
 */
export async function activeWorkspaceId(): Promise<string | null> {
  const context = await getWorkspaceContext();
  if (!context.enabled) return (await getOpenWorkspace())?.workspaceId ?? null;
  if (!context.workspace) throw new Error("workspace context missing");
  return context.workspace.workspaceId;
}

export type WorkspaceWriteScope = {
  workspaceId: string | null;
  /** Legacy user_id column owner; the workspace owner when workspaces are enabled. */
  ownerId: string;
};

/**
 * Scope for writes: workspace id when the flag is on (members may write to another
 * account's workspace) and the legacy owner uuid used by the user_id columns.
 */
/** Enforce a workspace permission on writes; legacy single-owner mode stays unchanged. */
export async function requireWorkspacePermission(permission: WorkspacePermission): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context.enabled) return;
  if (!context.workspace) throw new Error("workspace context missing");
  if (!can(context.workspace.role, permission, context.workspace.isOwner)) {
    throw new Error(`workspace permission denied: ${permission}`);
  }
}

/**
 * Authenticated user id for per-user operations (such as monthly free-trial quota).
 * Fails closed in prod when no verified user session exists.
 */
export async function requireActorId(): Promise<string> {
  const context = await getWorkspaceContext();
  if (context.enabled) {
    if (!context.accountId) throw new Error("authenticated user missing");
    return context.accountId;
  }
  const ownerId = process.env.SUPABASE_USER_ID;
  if (!ownerId) throw new Error("SUPABASE_USER_ID missing");
  return ownerId;
}

export async function writeScope(): Promise<WorkspaceWriteScope> {
  const context = await getWorkspaceContext();
  if (context.enabled) {
    if (!context.workspace) throw new Error("workspace context missing");
    return {
      workspaceId: context.workspace.workspaceId,
      ownerId: context.workspace.ownerId,
    };
  }
  // Open access shares the owner's workspace so reads and writes stay in one scope.
  const shared = await getOpenWorkspace();
  if (shared) return { workspaceId: shared.workspaceId, ownerId: shared.ownerId };
  const ownerId = process.env.SUPABASE_USER_ID;
  if (!ownerId) throw new Error("SUPABASE_USER_ID missing");
  return { workspaceId: null, ownerId };
}
