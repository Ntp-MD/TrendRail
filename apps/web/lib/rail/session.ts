import "server-only";

import { getVerifiedUser } from "@/lib/auth/verified-user";
import { getWorkspaceContext } from "@/lib/workspaces/context";

export type RailSession = {
  mode: "guest" | "member";
  signedIn: boolean;
  accountId: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
};

/**
 * Verified Rail scope for one turn. A signed-in account without an active workspace keeps
 * public help only; no workspace identifier is returned until membership is verified.
 */
export async function resolveRailSession(): Promise<RailSession> {
  const user = await getVerifiedUser();
  if (!user.id) {
    return {
      mode: "guest",
      signedIn: false,
      accountId: null,
      workspaceId: null,
      workspaceName: null,
    };
  }
  const context = await getWorkspaceContext();
  if (!context.workspace) {
    return {
      mode: "guest",
      signedIn: true,
      accountId: user.id,
      workspaceId: null,
      workspaceName: null,
    };
  }
  return {
    mode: "member",
    signedIn: true,
    accountId: user.id,
    workspaceId: context.workspace.workspaceId,
    workspaceName: context.workspace.name,
  };
}
