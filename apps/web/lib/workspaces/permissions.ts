/** Workspace permission catalog and role helpers (pure; shared by web/server/tests). */
import { OWNER_ONLY_PERMISSIONS, WORKSPACE_PERMISSIONS, type WorkspacePermission } from "./rules";

export type { WorkspacePermission };
export { OWNER_ONLY_PERMISSIONS, WORKSPACE_PERMISSIONS };

export type WorkspaceRole = {
  name: string;
  permissions: readonly WorkspacePermission[];
  isSystem?: boolean;
};

const DELEGABLE = WORKSPACE_PERMISSIONS.filter(
  (permission) => !OWNER_ONLY_PERMISSIONS.includes(permission),
);

export const DEFAULT_ROLES: readonly WorkspaceRole[] = [
  { name: "admin", permissions: DELEGABLE, isSystem: true },
  {
    name: "editor",
    permissions: ["items.view", "items.manage", "collect.run", "sources.manage", "exports.run"],
    isSystem: true,
  },
  { name: "viewer", permissions: ["items.view"], isSystem: true },
];

export const ROLE_NAME_MAX = 32;

export function isWorkspacePermission(value: string): value is WorkspacePermission {
  return (WORKSPACE_PERMISSIONS as readonly string[]).includes(value);
}

export function isOwnerOnly(permission: string): boolean {
  return (OWNER_ONLY_PERMISSIONS as readonly string[]).includes(permission);
}

/** Owner bypasses the catalog; members need the exact permission. */
export function can(
  role: Pick<WorkspaceRole, "permissions"> | null | undefined,
  permission: WorkspacePermission,
  isOwner = false,
): boolean {
  if (isOwner) return true;
  return Boolean(role?.permissions.includes(permission));
}

/** Drop unknown, duplicate, and owner-only permissions from custom role input. */
export function sanitizePermissions(input: readonly string[]): WorkspacePermission[] {
  return [
    ...new Set(
      input.filter(
        (permission): permission is WorkspacePermission =>
          isWorkspacePermission(permission) && !isOwnerOnly(permission),
      ),
    ),
  ];
}

/** Trimmed, non-empty, ≤32 characters; returns null when invalid. */
export function normalizeRoleName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, " ");
  if (!name || name.length > ROLE_NAME_MAX) return null;
  if (["owner", "admin", "editor", "viewer"].includes(name.toLowerCase())) return null;
  return name;
}
