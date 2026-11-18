/**
 * Single source of truth for workspace limits, expiry windows, and the permission
 * catalog. The SQL migration enforces the same values; `tests/node/workspace_rules.test.cjs`
 * fails if the two drift apart. Never edit an applied migration to follow this file.
 */

export const WORKSPACE_LIMITS = {
  owned: 3,
  shared: 2,
} as const;

export const EXPIRY_DAYS = [3, 7, 15, 30] as const;
export type ExpiryDays = (typeof EXPIRY_DAYS)[number];

export const WORKSPACE_PERMISSIONS = [
  "items.view",
  "items.manage",
  "collect.run",
  "sources.manage",
  "exports.run",
  "members.manage",
  "roles.manage",
  "sharing.manage",
  "workspace.settings",
  "workspace.delete",
  "workspace.transfer",
] as const;
export type WorkspacePermission = (typeof WORKSPACE_PERMISSIONS)[number];

/** Never grantable to a custom role; owner actions only. */
export const OWNER_ONLY_PERMISSIONS: readonly WorkspacePermission[] = [
  "roles.manage",
  "workspace.settings",
  "workspace.delete",
  "workspace.transfer",
];
