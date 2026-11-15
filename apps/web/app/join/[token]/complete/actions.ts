"use server";

import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { claimAccountInvite, lookupAccountInvite } from "@/lib/workspaces/invites";
import { normalizeEmail } from "@/lib/workspaces/invites-core";
import {
  ensurePersonalWorkspace,
  hasActiveOwnedWorkspace,
} from "@/lib/workspaces/personal-workspace";

/** Verified-session step: set a password, claim the single-use invite, provision the bucket. */
export async function completeAccountInvite(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const back = `/join/${token}/complete`;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect(`/login?next=${encodeURIComponent(back)}`);

  const invite = await lookupAccountInvite(token);
  if (invite?.state !== "valid") redirect(`/join/${token}?error=claimed`);
  if (!invite.email || normalizeEmail(invite.email) !== normalizeEmail(user.email)) {
    redirect(`/join/${token}?error=bound`);
  }
  // Account invites create a personal bucket; an account that already owns one must not
  // silently consume the invite or get a second bucket from this flow.
  if (await hasActiveOwnedWorkspace(user.id)) redirect(`/join/${token}?error=has-workspace`);
  if (password.length < 8) redirect(`${back}?error=password`);
  if (password !== confirm) redirect(`${back}?error=confirm`);

  // Order matters: password first, then idempotent workspace, then atomic invite claim.
  const { error: passwordError } = await supabase.auth.updateUser({ password });
  if (passwordError) {
    console.error("invite password update failed:", passwordError.message);
    redirect(`${back}?error=password`);
  }

  await ensurePersonalWorkspace(user.id);

  try {
    await claimAccountInvite({ token, userId: user.id, email: user.email });
  } catch {
    redirect(`/join/${token}?error=claimed`);
  }

  redirect("/live");
}
