import "server-only";

import { canAccess } from "@/lib/auth/owner";
import { isWorkspaceMember } from "@/lib/auth/workspace-access";

/**
 * Owner and legacy invite-allowlist accounts pass directly; every other signed-in account
 * must be an active member of at least one workspace. Invite completion is handled separately
 * before the account gets its first workspace.
 */
export async function canAppAccess(
  userId: string | null | undefined,
  email: string | null | undefined,
): Promise<boolean> {
  if (canAccess(userId, email)) return true;
  if (!userId) return false;
  return isWorkspaceMember(userId);
}
