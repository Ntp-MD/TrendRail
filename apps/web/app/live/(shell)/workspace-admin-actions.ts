"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePlatformOwner } from "@/lib/auth/platform";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getWorkspaceContext, type WorkspaceContext } from "@/lib/workspaces/context";
import {
  acceptWorkspaceInvite,
  createAccountInvite,
  createWorkspaceInvite,
} from "@/lib/workspaces/invites";
import {
  can,
  normalizeRoleName,
  sanitizePermissions,
  type WorkspacePermission,
} from "@/lib/workspaces/permissions";

async function workspaceContext(): Promise<
  WorkspaceContext & { workspace: NonNullable<WorkspaceContext["workspace"]> }
> {
  const context = await getWorkspaceContext();
  if (!context.enabled || !context.workspace) throw new Error("workspace context missing");
  return context as WorkspaceContext & {
    workspace: NonNullable<WorkspaceContext["workspace"]>;
  };
}

function assertPermission(
  context: WorkspaceContext & { workspace: NonNullable<WorkspaceContext["workspace"]> },
  permission: WorkspacePermission,
): void {
  if (!can(context.workspace.role, permission, context.workspace.isOwner)) {
    throw new Error(`permission denied: ${permission}`);
  }
}

function assertOwner(
  context: WorkspaceContext & { workspace: NonNullable<WorkspaceContext["workspace"]> },
): void {
  if (!context.workspace.isOwner) throw new Error("workspace owner only");
}

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

function days(form: FormData): number {
  return Number(form.get("days")) || 7;
}

export async function createWorkspaceRole(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertOwner(context);
  const name = normalizeRoleName(text(form, "name"));
  if (!name) throw new Error("invalid role name");
  const permissions = sanitizePermissions(form.getAll("permissions").map(String));
  const { error } = await supabaseAdmin().from("workspace_roles").insert({
    workspace_id: context.workspace.workspaceId,
    name,
    permissions,
    is_system: false,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/live/settings");
}

export async function deleteWorkspaceRole(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertOwner(context);
  const id = text(form, "id");
  if (!id) return;
  const db = supabaseAdmin();
  const { data: role } = await db
    .from("workspace_roles")
    .select("is_system")
    .eq("id", id)
    .eq("workspace_id", context.workspace.workspaceId)
    .maybeSingle();
  if (!role || (role as { is_system: boolean }).is_system) return;
  const { error } = await db
    .from("workspace_roles")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.workspaceId);
  if (error) throw new Error(error.message);
  revalidatePath("/live/settings");
}

export async function inviteWorkspaceMember(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "members.manage");
  const roleId = text(form, "roleId");
  if (!roleId) throw new Error("role required");
  const email = text(form, "email");
  const token = await createWorkspaceInvite({
    workspaceId: context.workspace.workspaceId,
    roleId,
    email: email || undefined,
    days: days(form),
    createdBy: context.workspace.ownerId,
  });
  revalidatePath("/live/settings");
  redirect(`/live/settings?workspaceInvite=${encodeURIComponent(token)}`);
}

export async function revokeWorkspaceInvite(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "members.manage");
  const id = text(form, "id");
  if (!id) return;
  const { error } = await supabaseAdmin()
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", context.workspace.workspaceId)
    .is("used_at", null);
  if (error) throw new Error(error.message);
  revalidatePath("/live/settings");
}

export async function removeWorkspaceMember(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "members.manage");
  const userId = text(form, "userId");
  if (!userId || userId === context.workspace.ownerId) return;

  const db = supabaseAdmin();
  const { data: target } = await db
    .from("workspace_members")
    .select("is_owner,role_id,workspace_roles(name)")
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!target || (target as { is_owner: boolean }).is_owner) return;
  const roleRows = (target as unknown as { workspace_roles: { name: string }[] }).workspace_roles;
  const roleName = roleRows?.[0]?.name;
  if (roleName === "admin" && !context.workspace.isOwner) throw new Error("owner required");

  const { error } = await db
    .from("workspace_members")
    .delete()
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/live/settings");
}

export async function changeWorkspaceMemberRole(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "members.manage");
  const userId = text(form, "userId");
  const roleId = text(form, "roleId");
  if (!userId || !roleId || userId === context.workspace.ownerId) return;

  const db = supabaseAdmin();
  const { data: role } = await db
    .from("workspace_roles")
    .select("name")
    .eq("id", roleId)
    .eq("workspace_id", context.workspace.workspaceId)
    .maybeSingle();
  if (!role) throw new Error("role does not belong to this workspace");
  if ((role as { name: string }).name === "admin" && !context.workspace.isOwner) {
    throw new Error("owner required");
  }

  const { error } = await db
    .from("workspace_members")
    .update({ role_id: roleId })
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId)
    .eq("is_owner", false);
  if (error) throw new Error(error.message);
  revalidatePath("/live/settings");
}

export async function inviteAccount(form: FormData): Promise<void> {
  const user = await requirePlatformOwner();
  const email = text(form, "email");
  const token = await createAccountInvite({
    email,
    days: days(form),
    createdBy: user.id,
  });
  revalidatePath("/live/settings");
  redirect(`/live/settings?accountInvite=${encodeURIComponent(token)}`);
}

/** Accept a workspace invite for the signed-in account (used by /live/join/[token]). */
export async function acceptInviteFromLink(form: FormData): Promise<void> {
  const token = text(form, "token");
  const supabase = await import("@/lib/supabase/ssr").then((module) =>
    module.createSupabaseServerClient(),
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) throw new Error("login required");
  await acceptWorkspaceInvite({ token, userId: user.id, email: user.email });
  revalidatePath("/live", "layout");
  redirect("/live");
}
