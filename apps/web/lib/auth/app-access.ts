import "server-only";

import { isOwner } from "@/lib/auth/owner";
import { isWorkspaceMember } from "@/lib/auth/workspace-access";

export async function canAppAccess(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  return isOwner(userId) || isWorkspaceMember(userId);
}
