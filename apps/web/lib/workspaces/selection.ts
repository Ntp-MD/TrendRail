/** Pure workspace-selection helpers (used by the server context and tests). */

import type { WorkspacePermission, WorkspaceRole } from "@/lib/workspaces/permissions";

export const WORKSPACE_COOKIE = "trendrail-workspace";

export type WorkspaceMembership = {
  workspaceId: string;
  name: string;
  slug: string;
  ownerId: string;
  isOwner: boolean;
  roleName: string | null;
  permissions: readonly WorkspacePermission[];
  role: Pick<WorkspaceRole, "permissions"> | null;
};

/** Active workspaces visible to the account, in a stable owner-first order. */
export function sortMemberships(
  memberships: readonly WorkspaceMembership[],
): WorkspaceMembership[] {
  return [...memberships].sort((a, b) => {
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    return a.name.localeCompare(b.name, "th");
  });
}

/**
 * Cookie wins only when it points at an active membership; otherwise fall back to the
 * first workspace (owner workspaces first). Returns null when the account has none.
 */
export function selectMembership(
  memberships: readonly WorkspaceMembership[],
  cookieValue: string | null | undefined,
): WorkspaceMembership | null {
  const ordered = sortMemberships(memberships);
  if (!ordered.length) return null;
  if (cookieValue) {
    const saved = ordered.find((membership) => membership.workspaceId === cookieValue);
    if (saved) return saved;
  }
  return ordered[0];
}

/** Workspace switcher label, e.g. "ITOPPLUS · owner" or "Client A · editor". */
export function membershipLabel(membership: WorkspaceMembership): string {
  return `${membership.name} · ${membership.isOwner ? "owner" : (membership.roleName ?? "member")}`;
}
