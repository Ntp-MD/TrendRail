import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import type { WorkspacePermission } from "@/lib/workspaces/permissions";

export type WorkspaceRoleRow = {
  id: string;
  name: string;
  permissions: WorkspacePermission[];
  isSystem: boolean;
};

export type WorkspaceMemberRow = {
  userId: string;
  email: string;
  roleId: string | null;
  roleName: string | null;
  isOwner: boolean;
  joinedAt: string;
};

export type PendingInviteRow = {
  id: string;
  email: string | null;
  roleName: string;
  expiresAt: string;
  createdAt: string;
};

type MemberQueryRow = {
  user_id: string;
  is_owner: boolean;
  joined_at: string;
  role_id: string | null;
  workspace_roles: { name: string } | null;
};

type RoleQueryRow = {
  id: string;
  name: string;
  permissions: string[];
  is_system: boolean;
};

type InviteQueryRow = {
  id: string;
  email: string | null;
  expires_at: string;
  created_at: string;
  workspace_roles: { name: string } | null;
};

export type AccountWorkspaceRow = {
  id: string;
  name: string;
  createdAt: string;
  archivedAt: string | null;
};

/** Owned workspaces including archived ones, for the workspace manager + slot usage. */
export async function listAccountWorkspaces(accountId: string): Promise<AccountWorkspaceRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("workspaces")
    .select("id,name,created_at,deleted_at")
    .eq("owner_id", accountId)
    .order("created_at");
  if (error) throw new Error(`account workspaces: ${error.message}`);
  return (
    (data ?? []) as unknown as {
      id: string;
      name: string;
      created_at: string;
      deleted_at: string | null;
    }[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    archivedAt: row.deleted_at,
  }));
}

export async function listWorkspaceRoles(workspaceId: string): Promise<WorkspaceRoleRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("workspace_roles")
    .select("id,name,permissions,is_system")
    .eq("workspace_id", workspaceId)
    .order("is_system", { ascending: false })
    .order("name");
  if (error) throw new Error(`workspace roles: ${error.message}`);
  return ((data ?? []) as RoleQueryRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    permissions: row.permissions as WorkspacePermission[],
    isSystem: row.is_system,
  }));
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("workspace_members")
    .select("user_id,is_owner,joined_at,role_id,workspace_roles(name)")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .order("is_owner", { ascending: false })
    .order("joined_at");
  if (error) throw new Error(`workspace members: ${error.message}`);

  const rows = (data ?? []) as unknown as MemberQueryRow[];
  return Promise.all(
    rows.map(async (row) => {
      let email = "";
      try {
        const { data: user } = await db.auth.admin.getUserById(row.user_id);
        email = user.user?.email ?? "";
      } catch {
        // Email lookup is display-only.
      }
      return {
        userId: row.user_id,
        email,
        roleId: row.role_id,
        roleName: row.workspace_roles?.name ?? null,
        isOwner: row.is_owner,
        joinedAt: row.joined_at,
      };
    }),
  );
}

export async function listPendingWorkspaceInvites(
  workspaceId: string,
): Promise<PendingInviteRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("workspace_invites")
    .select("id,email,expires_at,created_at,workspace_roles(name)")
    .eq("workspace_id", workspaceId)
    .is("used_at", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`workspace invites: ${error.message}`);
  return ((data ?? []) as unknown as InviteQueryRow[]).map((row) => ({
    id: row.id,
    email: row.email,
    roleName: row.workspace_roles?.name ?? "viewer",
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));
}
