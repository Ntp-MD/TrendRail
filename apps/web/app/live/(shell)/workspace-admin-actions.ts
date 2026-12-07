"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { requirePlatformOwner } from "@/lib/auth/platform";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { getWorkspaceContext, type WorkspaceContext } from "@/lib/workspaces/context";
import {
  acceptWorkspaceInvite,
  createAccountInvite,
  createWorkspaceInvite,
  revokeAccountInvite as revokeAccountInviteRow,
} from "@/lib/workspaces/invites";
import { workspaceSlotState } from "@/lib/workspaces/limits";
import {
  can,
  normalizeRoleName,
  sanitizePermissions,
  type WorkspacePermission,
} from "@/lib/workspaces/permissions";
import { WORKSPACE_COOKIE } from "@/lib/workspaces/selection";
import { createWorkspaceShare, revokeWorkspaceShare } from "@/lib/workspaces/shares";
import { normalizeKeywordScope } from "@/lib/workspaces/shares-core";

async function workspaceContext(): Promise<
  WorkspaceContext & { workspace: NonNullable<WorkspaceContext["workspace"]> }
> {
  // Uniform gate, matching items/settings actions: a read-only variant fails with the
  // clear "writes are disabled" message instead of "workspace context missing".
  assertWritable();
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
  await flashToast("Role created");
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
  await flashToast("Role deleted");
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
    createdBy: context.accountId ?? context.workspace.ownerId,
    isOwner: context.workspace.isOwner,
  });
  await flashToast("Workspace invite created");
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
  await flashToast("Invite revoked");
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
  // The membership foreign key returns one related role row, not an array. Read that shape
  // so the admin protection check cannot be skipped.
  const role = (target as unknown as { workspace_roles: { name: string } | null }).workspace_roles;
  if (role?.name === "admin" && !context.workspace.isOwner) throw new Error("owner required");

  const { error } = await db
    .from("workspace_members")
    .delete()
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  await flashToast("Member removed");
  revalidatePath("/live/settings");
}

export async function changeWorkspaceMemberRole(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "members.manage");
  const userId = text(form, "userId");
  const roleId = text(form, "roleId");
  // A member must never change their own role; members.manage is not self-escalation.
  if (!userId || !roleId || userId === context.accountId || userId === context.workspace.ownerId) {
    return;
  }

  const db = supabaseAdmin();
  const { data: member, error: memberError } = await db
    .from("workspace_members")
    .select("workspace_roles(name,permissions)")
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (memberError) throw new Error(memberError.message);
  // The membership foreign key returns one related role row, not an array.
  const targetRole = (
    member as unknown as {
      workspace_roles: { name: string; permissions: string[] | null } | null;
    } | null
  )?.workspace_roles;
  if (targetRole?.name === "admin" && !context.workspace.isOwner) {
    throw new Error("owner required");
  }

  const { data: role, error: roleError } = await db
    .from("workspace_roles")
    .select("name,permissions")
    .eq("id", roleId)
    .eq("workspace_id", context.workspace.workspaceId)
    .maybeSingle();
  if (roleError) throw new Error(roleError.message);
  if (!role) throw new Error("role does not belong to this workspace");
  const nextRole = role as { name: string; permissions: string[] | null };
  if (nextRole.name === "admin" && !context.workspace.isOwner) {
    throw new Error("owner required");
  }
  if (!context.workspace.isOwner) {
    const allowed = new Set<string>(context.workspace.permissions);
    const targetPermissions = Array.isArray(targetRole?.permissions)
      ? targetRole.permissions
      : [];
    const nextPermissions = Array.isArray(nextRole.permissions) ? nextRole.permissions : [];
    // Neither the member's current role nor the new role may exceed the actor's
    // permissions; otherwise members.manage would allow privilege escalation.
    if (
      [...targetPermissions, ...nextPermissions].some(
        (permission) => !allowed.has(permission),
      )
    ) {
      throw new Error("permission denied: role exceeds your permissions");
    }
  }

  const { error } = await db
    .from("workspace_members")
    .update({ role_id: roleId })
    .eq("workspace_id", context.workspace.workspaceId)
    .eq("user_id", userId)
    .eq("is_owner", false);
  if (error) throw new Error(error.message);
  await flashToast("Member role updated");
  revalidatePath("/live/settings");
}

export async function createShareLink(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "sharing.manage");
  const keywords = normalizeKeywordScope(text(form, "keywords"));
  const allowDownloads = form.get("allowDownloads") === "on";
  const token = await createWorkspaceShare({
    workspaceId: context.workspace.workspaceId,
    keywords,
    days: days(form),
    allowDownloads,
    createdBy: context.accountId ?? context.workspace.ownerId,
  });
  await flashToast("Share link created");
  revalidatePath("/live/settings");
  redirect(`/live/settings?shareLink=${encodeURIComponent(token)}`);
}

export async function revokeShareLink(form: FormData): Promise<void> {
  const context = await workspaceContext();
  assertPermission(context, "sharing.manage");
  const id = text(form, "id");
  if (!id) return;
  await revokeWorkspaceShare(context.workspace.workspaceId, id);
  await flashToast("Share link revoked");
  revalidatePath("/live/settings");
}

export async function inviteAccount(form: FormData): Promise<void> {
  assertWritable();
  const user = await requirePlatformOwner();
  const token = await createAccountInvite({
    days: days(form),
    createdBy: user.id,
  });
  await flashToast("Account invite created");
  revalidatePath("/live/settings");
  redirect(`/live/settings?accountInvite=${encodeURIComponent(token)}`);
}

export async function revokeAccountInviteAction(form: FormData): Promise<void> {
  assertWritable();
  await requirePlatformOwner();
  const id = text(form, "id");
  if (!id) return;
  await revokeAccountInviteRow(id);
  await flashToast("Account invite revoked");
  revalidatePath("/live/settings");
}

function limitCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("workspace_limit_owned")) return "limit-owned";
  if (message.includes("workspace_limit_shared")) return "limit-shared";
  return "workspace";
}

export async function createOwnedWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  if (!context.accountId) redirect("/live/settings?workspaceError=auth");
  const name = text(form, "name");
  if (!name) redirect("/live/settings?workspaceError=name");

  const slots = workspaceSlotState({
    owned: context.memberships.filter((membership) => membership.isOwner).length,
    shared: context.memberships.filter((membership) => !membership.isOwner).length,
  });
  if (!slots.canCreateOwned) redirect("/live/settings?workspaceError=limit-owned");

  let workspaceId: string | null = null;
  try {
    const { data, error } = await supabaseAdmin()
      .from("workspaces")
      .insert({
        name: name.slice(0, 80),
        slug: `workspace-${randomUUID()}`,
        owner_id: context.accountId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    workspaceId = (data as { id: string }).id;
  } catch (error) {
    redirect(`/live/settings?workspaceError=${limitCode(error)}`);
  }

  if (!workspaceId) redirect("/live/settings?workspaceError=workspace");
  const store = await cookies();
  store.set(WORKSPACE_COOKIE, workspaceId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  await flashToast("Workspace created");
  revalidatePath("/live", "layout");
  redirect("/live");
}

export async function renameWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  if (!context.accountId) redirect("/live/settings?workspaceError=auth");
  const id = text(form, "id");
  const name = text(form, "name").slice(0, 80);
  if (!id || !name) redirect("/live/settings?workspaceError=name");
  const { data, error } = await supabaseAdmin()
    .from("workspaces")
    .update({ name })
    .eq("id", id)
    .eq("owner_id", context.accountId)
    .is("deleted_at", null)
    .select("id");
  // PostgREST returns error:null even when zero rows matched (stale tab, archived row,
  // or a non-owner POST), so an empty result must not be reported as a success.
  if (error || !data?.length) redirect("/live/settings?workspaceError=workspace");
  await flashToast("Workspace renamed");
  revalidatePath("/live", "layout");
  redirect("/live/settings?workspaceRenamed=1");
}

export async function leaveWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  const id = text(form, "id");
  if (!context.accountId || !id) return;
  const membership = context.memberships.find((entry) => entry.workspaceId === id);
  if (!membership || membership.isOwner) return;

  const { error } = await supabaseAdmin()
    .from("workspace_members")
    .delete()
    .eq("workspace_id", id)
    .eq("user_id", context.accountId)
    .eq("is_owner", false);
  if (error) throw new Error(error.message);

  if (id === context.workspace.workspaceId) {
    const store = await cookies();
    store.delete(WORKSPACE_COOKIE);
  }
  await flashToast("You left the workspace");
  revalidatePath("/live", "layout");
  redirect("/live/settings");
}

export async function archiveOwnedWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  const id = text(form, "id");
  if (!context.accountId || !id) return;
  // Never archive the only active membership: the shell would have no workspace to render.
  if (context.memberships.length <= 1) {
    redirect("/live/settings?workspaceError=last-workspace");
  }
  const { error } = await supabaseAdmin()
    .from("workspaces")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", context.accountId);
  if (error) throw new Error(error.message);

  if (id === context.workspace.workspaceId) {
    const store = await cookies();
    store.delete(WORKSPACE_COOKIE);
  }
  await flashToast("Workspace archived");
  revalidatePath("/live", "layout");
  redirect("/live/settings?workspaceArchived=1");
}

export async function deleteWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  if (!context.accountId) redirect("/live/settings?workspaceError=auth");
  const id = text(form, "id");
  if (!id) redirect("/live/settings?workspaceError=workspace");

  // The form carries an id from the memberships table; only an owner of that exact
  // workspace may delete it. A member on a stale tab cannot delete the owner's row.
  const target = context.memberships.find((entry) => entry.workspaceId === id);
  if (!target?.isOwner) redirect("/live/settings?workspaceError=workspace");

  const lastActive = context.memberships.length === 1 && context.memberships[0].workspaceId === id;

  // Create the replacement before the irreversible delete. If the insert fails,
  // the original workspace and all of its data stay intact.
  let replacementId: string | null = null;
  if (lastActive) {
    try {
      const { data: created, error: createError } = await supabaseAdmin()
        .from("workspaces")
        .insert({
          name: "My workspace",
          slug: `workspace-${randomUUID()}`,
          owner_id: context.accountId,
        })
        .select("id")
        .single();
      if (createError) throw new Error(createError.message);
      replacementId = (created as { id: string }).id;
    } catch {
      redirect("/live/settings?workspaceError=workspace");
    }
    if (!replacementId) redirect("/live/settings?workspaceError=workspace");
  }

  const { data, error } = await supabaseAdmin()
    .from("workspaces")
    .delete()
    .eq("id", id)
    .eq("owner_id", context.accountId)
    .is("deleted_at", null)
    .select("id");
  // PostgREST reports error:null when zero rows matched (stale tab or archived row).
  // Never report success without a confirmed deletion; a replacement created above
  // is a harmless empty workspace if this fails.
  if (error || !data?.length) redirect("/live/settings?workspaceError=workspace");

  if (lastActive && replacementId) {
    const store = await cookies();
    store.set(WORKSPACE_COOKIE, replacementId, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
    });
    await flashToast("Workspace deleted");
    revalidatePath("/live", "layout");
    redirect("/live");
  }

  if (id === context.workspace.workspaceId) {
    const store = await cookies();
    store.delete(WORKSPACE_COOKIE);
  }
  await flashToast("Workspace deleted");
  revalidatePath("/live", "layout");
  redirect("/live/settings?workspaceDeleted=1");
}

export async function restoreOwnedWorkspace(form: FormData): Promise<void> {
  const context = await workspaceContext();
  const id = text(form, "id");
  if (!context.accountId || !id) return;
  try {
    const { error } = await supabaseAdmin()
      .from("workspaces")
      .update({ deleted_at: null })
      .eq("id", id)
      .eq("owner_id", context.accountId);
    if (error) throw new Error(error.message);
  } catch (error) {
    redirect(`/live/settings?workspaceError=${limitCode(error)}`);
  }
  await flashToast("Workspace restored");
  revalidatePath("/live", "layout");
  redirect("/live/settings?workspaceRestored=1");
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
  await flashToast("Workspace joined");
  revalidatePath("/live", "layout");
  redirect("/live");
}
