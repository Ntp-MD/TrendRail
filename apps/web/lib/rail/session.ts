import "server-only";

import { getVerifiedUser } from "@/lib/auth/verified-user";
import type { RailKnowledgeRole } from "@/lib/rail/knowledge-types";
import { appVariant } from "@/lib/variant";
import { isOpenAccess } from "@/lib/variant-core";
import { getOpenWorkspace, getWorkspaceContext } from "@/lib/workspaces/context";

export type RailSession = {
  mode: "guest" | "member";
  signedIn: boolean;
  accountId: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
  role: RailKnowledgeRole | null;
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
      role: null,
    };
  }
  // Open access: every visitor shares the owner's member session, so Raily and Lead
  // keep full access to the shared workspace instead of dropping to public help.
  if (appVariant() === "prod" && isOpenAccess()) {
    const workspace = await getOpenWorkspace().catch(() => null);
    if (workspace) {
      return {
        mode: "member",
        signedIn: true,
        accountId: user.id,
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.name,
        role: "owner",
      };
    }
  }
  const context = await getWorkspaceContext();
  if (!context.workspace) {
    return {
      mode: "guest",
      signedIn: true,
      accountId: user.id,
      workspaceId: null,
      workspaceName: null,
      role: null,
    };
  }
  return {
    mode: "member",
    signedIn: true,
    accountId: user.id,
    workspaceId: context.workspace.workspaceId,
    workspaceName: context.workspace.name,
    // A custom role with view-only access must stay read-only in Rail. Only roles that
    // can manage items or run collection map to editor; role names are not trusted.
    role: context.workspace.isOwner
      ? "owner"
      : context.workspace.roleName === "admin"
        ? "admin"
        : context.workspace.roleName === "viewer"
          ? "viewer"
          : context.workspace.roleName === "editor" ||
              context.workspace.permissions.includes("items.manage") ||
              context.workspace.permissions.includes("collect.run")
            ? "editor"
            : "viewer",
  };
}
