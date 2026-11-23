"use server";

import { redirect } from "next/navigation";

import { type ApprovalSession, approveForSession } from "@/lib/agent/approval";
import { createAgentAuth } from "@/lib/agent/auth";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { createSupabaseAgentStore, type SupabaseLike } from "@/lib/agent/supabase-store";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";

/**
 * Browser pairing approval. Kept at module scope: a server action defined inside the page
 * component captures the Supabase store (functions), which Next cannot serialize for
 * progressive enhancement. Identity and workspace are re-read here, never trusted from the
 * form. The workspace displayed during review must still match the current session.
 */
export async function approvePairingAction(formData: FormData): Promise<void> {
  if (!isDeviceAgentEnabled()) redirect("/live?error=device_disabled");
  if (!isWritable()) redirect("/join/device?error=read_only");
  const user = await getVerifiedUser();
  if (!user) redirect("/login?next=/join/device");
  const userId = user.id;
  if (!userId) redirect("/login?next=/join/device");

  const context = await getWorkspaceContext();
  const session: ApprovalSession = {
    userId,
    workspaceId: context.workspace?.workspaceId ?? null,
    email: user.email ?? "",
    membershipActive: Boolean(context.enabled && context.workspace),
    permissions: [...(context.workspace?.permissions ?? [])],
    isOwner: Boolean(context.workspace?.isOwner),
  };
  if (!session.membershipActive || !session.workspaceId) {
    redirect("/join/device?error=no_membership");
  }
  if (formData.get("workspaceId") !== session.workspaceId) {
    redirect("/join/device?error=workspace_changed");
  }

  const store = createSupabaseAgentStore(supabaseAdmin() as unknown as SupabaseLike);
  const result = await approveForSession({
    approve: createAgentAuth(store).approvePairing,
    session,
    body: { code: formData.get("code") },
  });
  if (!result.ok) redirect(`/join/device?error=${result.reason}`);
  await flashToast("จับคู่อุปกรณ์สำเร็จ — เลือกเครื่องนี้ในช่อง “ตำแหน่งที่รัน”");
  redirect("/live?device=paired");
}
