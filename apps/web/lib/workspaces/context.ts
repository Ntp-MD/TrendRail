import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { appVariant } from "@/lib/variant";
import type { WorkspacePermission } from "@/lib/workspaces/permissions";
import {
  selectMembership,
  WORKSPACE_COOKIE,
  type WorkspaceMembership,
} from "@/lib/workspaces/selection";

export type WorkspaceContext = {
  /** Feature flag + prod variant. */
  enabled: boolean;
  /** Signed-in account id (null in legacy/disabled mode or when auth is unavailable). */
  accountId: string | null;
  workspace: WorkspaceMembership | null;
  memberships: WorkspaceMembership[];
};

const EMPTY: WorkspaceContext = {
  enabled: false,
  accountId: null,
  workspace: null,
  memberships: [],
};

/** Workspaces are opt-in until the migration + app code land together. */
export function workspacesEnabled(): boolean {
  return process.env.WORKSPACES_ENABLED === "1" && appVariant() === "prod";
}

type MembershipRow = {
  workspace_id: string;
  is_owner: boolean;
  status: string;
  workspace_roles: { name: string; permissions: string[] } | null;
  workspaces: { name: string; slug: string; owner_id: string; deleted_at: string | null } | null;
};

function toMembership(row: MembershipRow): WorkspaceMembership | null {
  const workspace = row.workspaces;
  if (!workspace || workspace.deleted_at) return null;
  const role = row.workspace_roles;
  const permissions = (role?.permissions ?? []) as WorkspacePermission[];
  return {
    workspaceId: row.workspace_id,
    name: workspace.name,
    slug: workspace.slug,
    ownerId: workspace.owner_id,
    isOwner: row.is_owner,
    roleName: role?.name ?? null,
    permissions,
    role: role ? { permissions } : null,
  };
}

/**
 * Resolve the active workspace for the signed-in owner. Cached per request so layout and
 * data helpers share one lookup. Disabled (flag off) resolves to EMPTY without any query.
 */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext> => {
  if (!workspacesEnabled()) return EMPTY;

  try {
    const auth = await createSupabaseServerClient();
    const {
      data: { user },
    } = await auth.auth.getUser();
    if (!user) return { enabled: true, accountId: null, workspace: null, memberships: [] };

    // Dynamic import keeps the service-role client out of the module graph when the flag
    // is off (and out of live/mockup bundles).
    const { supabaseAdmin } = await import("@/lib/supabase/server");
    const { data, error } = await supabaseAdmin()
      .from("workspace_members")
      .select(
        "workspace_id,is_owner,status,workspace_roles(name,permissions),workspaces(name,slug,owner_id,deleted_at)",
      )
      .eq("user_id", user.id)
      .eq("status", "active");
    if (error) return { enabled: true, accountId: user.id, workspace: null, memberships: [] };

    const memberships = ((data ?? []) as unknown as MembershipRow[])
      .map(toMembership)
      .filter((membership): membership is WorkspaceMembership => membership !== null);
    const cookieValue = (await cookies()).get(WORKSPACE_COOKIE)?.value ?? null;
    return {
      enabled: true,
      accountId: user.id,
      workspace: selectMembership(memberships, cookieValue),
      memberships,
    };
  } catch {
    // Schema not applied yet or Supabase unavailable: fail closed for data helpers.
    return { enabled: true, accountId: null, workspace: null, memberships: [] };
  }
});

/**
 * Workspace id for every scoped data query/write. Throws when the flag is on but the
 * account has no workspace, so a half-migrated deployment cannot read all rows.
 */
export async function requireWorkspaceId(): Promise<string> {
  const context = await getWorkspaceContext();
  if (!context.enabled) throw new Error("workspaces disabled");
  if (!context.workspace) throw new Error("workspace context missing");
  return context.workspace.workspaceId;
}
