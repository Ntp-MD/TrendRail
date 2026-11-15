"use server";

import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { consumeAccountInvite, lookupAccountInvite } from "@/lib/workspaces/invites";

/** Invite-only signup: the account email comes from the locked invite, never the form. */
export async function completeAccountSignup(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const back = `/join/${token}`;

  const invite = await lookupAccountInvite(token);
  if (invite?.state !== "valid") redirect(`${back}?error=invalid`);
  if (password.length < 8) redirect(`${back}?error=password`);
  if (password !== confirm) redirect(`${back}?error=confirm`);

  const { error } = await supabaseAdmin().auth.admin.createUser({
    email: invite.email,
    password,
    email_confirm: true,
  });
  if (error) {
    const exists = /already|registered|exists/i.test(error.message);
    redirect(`${back}?error=${exists ? "exists" : "create"}`);
  }

  await consumeAccountInvite(token, invite.email);

  const supabase = await createSupabaseServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: invite.email,
    password,
  });
  if (signInError) redirect(`/login?password=1&error=${encodeURIComponent(signInError.message)}`);

  // A new account has no workspace membership yet; /live would 403 until the owner
  // sends a workspace invite. Landing on /welcome explains the next step.
  redirect("/welcome");
}
