import type { WorkspacePermission } from "./permissions";

/** Minimal workspace shape the UI needs; null when the variant has no workspace. */
export type WorkspaceLike =
  | {
      isOwner: boolean;
      permissions: readonly string[];
    }
  | null
  | undefined;

export type WorkspaceCapabilities = {
  manageItems: boolean;
  collect: boolean;
  manageSources: boolean;
  exportData: boolean;
  manageMembers: boolean;
  manageRoles: boolean;
  manageShares: boolean;
  workspaceSettings: boolean;
};

/**
 * UI discovery flags derived from the same workspace permissions the server actions enforce.
 * Server checks stay authoritative; these only hide or disable controls.
 */
export function workspaceCapabilities(
  workspace: WorkspaceLike,
  writable = true,
): WorkspaceCapabilities {
  const allow = (permission: WorkspacePermission) =>
    writable &&
    (workspace?.isOwner === true || (workspace?.permissions ?? []).includes(permission));
  return {
    manageItems: allow("items.manage"),
    collect: allow("collect.run"),
    manageSources: allow("sources.manage"),
    exportData: allow("exports.run"),
    manageMembers: allow("members.manage"),
    manageRoles: writable && workspace?.isOwner === true,
    manageShares: allow("sharing.manage"),
    workspaceSettings: allow("workspace.settings"),
  };
}
