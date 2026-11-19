import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import {
  inviteExpiryAt,
  inviteMatchesEmail,
  inviteState,
  isValidEmail,
  normalizeEmail,
} from "@/lib/workspaces/invites-core";
import { createOpaqueToken, hashOpaqueToken, isOpaqueToken } from "@/lib/workspaces/tokens";

type WorkspaceInviteLookup = {
  id: string;
  workspace_id: string;
  role_id: string;
  email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  workspaces: { name: string; deleted_at: string | null } | null;
  workspace_roles: { name: string } | null;
};

type AccountInviteLookup = {
  id: string;
  email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  claimed_by: string | null;
};

export async function createWorkspaceInvite(input: {
  workspaceId: string;
  roleId: string;
  email?: string;
  days: number;
  createdBy: string;
  /** Must match the caller's ownership: inviting to the admin role needs owner authority. */
  isOwner: boolean;
}): Promise<string> {
  const db = supabaseAdmin();
  const { data: role, error: roleError } = await db
    .from("workspace_roles")
    .select("id,name")
    .eq("id", input.roleId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  if (roleError || !role) throw new Error("role does not belong to this workspace");
  // Same assignment authority as a direct role change: member managers cannot hand out
  // admin, only the workspace owner can.
  if ((role as { name: string }).name === "admin" && !input.isOwner) {
    throw new Error("owner required");
  }

  const expiresAt = inviteExpiryAt(input.days);
  if (!expiresAt) throw new Error("invalid invite expiry");
  const email = input.email ? normalizeEmail(input.email) : null;
  if (email && !isValidEmail(email)) throw new Error("invalid invite email");

  const { token, tokenHash } = createOpaqueToken();
  const { error } = await db.from("workspace_invites").insert({
    workspace_id: input.workspaceId,
    role_id: input.roleId,
    token_hash: tokenHash,
    email,
    created_by: input.createdBy,
    expires_at: expiresAt,
  });
  if (error) throw new Error(error.message);
  return token;
}

export async function lookupWorkspaceInvite(token: string): Promise<{
  state: ReturnType<typeof inviteState>;
  workspaceId: string;
  workspaceName: string;
  roleName: string;
  email: string | null;
} | null> {
  if (!isOpaqueToken(token)) return null;
  const { data, error } = await supabaseAdmin()
    .from("workspace_invites")
    .select(
      "id,workspace_id,role_id,email,expires_at,used_at,revoked_at,workspaces(name,deleted_at),workspace_roles(name)",
    )
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();
  if (error || !data) return null;
  const invite = data as unknown as WorkspaceInviteLookup;
  if (!invite.workspaces || invite.workspaces.deleted_at) return null;
  return {
    state: inviteState(invite),
    workspaceId: invite.workspace_id,
    workspaceName: invite.workspaces.name,
    roleName: invite.workspace_roles?.name ?? "viewer",
    email: invite.email,
  };
}

/** Consume a workspace invite for the signed-in account (returns the workspace id). */
export async function acceptWorkspaceInvite(input: {
  token: string;
  userId: string;
  email: string;
}): Promise<string> {
  if (!isOpaqueToken(input.token)) throw new Error("invalid invite");
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("workspace_invites")
    .select(
      "id,workspace_id,role_id,email,expires_at,used_at,revoked_at,workspaces(name,deleted_at),workspace_roles(name)",
    )
    .eq("token_hash", hashOpaqueToken(input.token))
    .maybeSingle();
  if (error || !data) throw new Error("invite not found");
  const invite = data as unknown as WorkspaceInviteLookup;
  if (!invite.workspaces || invite.workspaces.deleted_at) throw new Error("workspace unavailable");
  if (inviteState(invite) !== "valid") throw new Error("invite expired or used");
  if (!inviteMatchesEmail(invite, input.email)) throw new Error("invite email mismatch");

  // Claim and membership are one SQL function: the conditional UPDATE returns the invite to
  // exactly one caller, and the membership insert runs in the same transaction. A second
  // concurrent acceptance finds no row and admits nobody; a failed claim grants nothing.
  const { data: workspaceId, error: claimError } = await db.rpc("claim_workspace_invite", {
    p_token_hash: hashOpaqueToken(input.token),
    p_user_id: input.userId,
    p_email: input.email,
  });
  if (claimError || !workspaceId) throw new Error("invite expired or used");
  return workspaceId as string;
}

/** Owner-generated, open single-use invite. Email is bound by the first claimant. */
export async function createAccountInvite(input: {
  days: number;
  createdBy: string;
}): Promise<string> {
  const expiresAt = inviteExpiryAt(input.days);
  if (!expiresAt) throw new Error("invalid invite expiry");
  const { token, tokenHash } = createOpaqueToken();
  const { error } = await supabaseAdmin().from("account_invites").insert({
    token_hash: tokenHash,
    email: null,
    created_by: input.createdBy,
    expires_at: expiresAt,
  });
  if (error) throw new Error(error.message);
  return token;
}

export async function lookupAccountInvite(token: string): Promise<{
  state: ReturnType<typeof inviteState>;
  email: string | null;
  claimedBy: string | null;
} | null> {
  if (!isOpaqueToken(token)) return null;
  const { data, error } = await supabaseAdmin()
    .from("account_invites")
    .select("id,email,expires_at,used_at,revoked_at,claimed_by")
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();
  if (error || !data) return null;
  const invite = data as AccountInviteLookup;
  return { state: inviteState(invite), email: invite.email, claimedBy: invite.claimed_by };
}

async function findAccountInvite(token: string): Promise<AccountInviteLookup | null> {
  if (!isOpaqueToken(token)) return null;
  const { data, error } = await supabaseAdmin()
    .from("account_invites")
    .select("id,email,expires_at,used_at,revoked_at,claimed_by")
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();
  if (error || !data) return null;
  return data as AccountInviteLookup;
}

/**
 * Bind the invite's one recipient email before sending the magic link. Existing permits only
 * the same email (retry/resend); a different email is rejected.
 */
export async function bindAccountInviteEmail(token: string, rawEmail: string): Promise<string> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) throw new Error("invalid account email");
  const invite = await findAccountInvite(token);
  if (!invite || inviteState(invite) !== "valid") throw new Error("invite expired or used");
  if (invite.email) {
    if (normalizeEmail(invite.email) !== email) throw new Error("invite is bound to another email");
    return email;
  }
  const { error } = await supabaseAdmin()
    .from("account_invites")
    .update({ email })
    .eq("id", invite.id)
    .is("email", null);
  if (error) throw new Error(error.message);
  const check = await findAccountInvite(token);
  if (!check?.email || normalizeEmail(check.email) !== email) {
    throw new Error("invite is bound to another email");
  }
  return email;
}

export type PendingAccountInvite = {
  id: string;
  email: string | null;
  expiresAt: string;
  createdAt: string;
};

/** Platform owner view of account invites that can still be revoked. */
export async function listAccountInvites(): Promise<PendingAccountInvite[]> {
  const { data, error } = await supabaseAdmin()
    .from("account_invites")
    .select("id,email,expires_at,created_at")
    .is("used_at", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`account invites: ${error.message}`);
  return (
    (data ?? []) as unknown as {
      id: string;
      email: string | null;
      expires_at: string;
      created_at: string;
    }[]
  ).map((row) => ({
    id: row.id,
    email: row.email,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));
}

export async function revokeAccountInvite(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("account_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("used_at", null);
  if (error) throw new Error(error.message);
}

/** Undo a failed first bind so a typo'd email does not consume the invite forever. */
export async function releaseAccountInviteEmail(token: string, rawEmail: string): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!isOpaqueToken(token)) return;
  await supabaseAdmin()
    .from("account_invites")
    .update({ email: null })
    .eq("token_hash", hashOpaqueToken(token))
    .eq("email", email)
    .is("used_at", null);
}

/** One shot: mark the invite used for the verified session email. Returns the invite id. */
export async function claimAccountInvite(input: {
  token: string;
  userId: string;
  email: string;
}): Promise<string> {
  const email = normalizeEmail(input.email);
  const invite = await findAccountInvite(input.token);
  if (!invite || inviteState(invite) !== "valid") throw new Error("invite expired or used");
  if (!invite.email || normalizeEmail(invite.email) !== email) {
    throw new Error("invite email mismatch");
  }
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin()
    .from("account_invites")
    .update({ used_at: now, claimed_at: now, claimed_by: input.userId })
    .eq("id", invite.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("invite was already used");
  return invite.id;
}
