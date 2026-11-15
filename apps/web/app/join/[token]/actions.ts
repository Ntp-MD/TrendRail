"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import {
  bindAccountInviteEmail,
  lookupAccountInvite,
  releaseAccountInviteEmail,
} from "@/lib/workspaces/invites";
import { isValidEmail, normalizeEmail } from "@/lib/workspaces/invites-core";

function siteUrl(requestHeaders: Headers): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  const host = requestHeaders.get("host");
  if (!host) return "http://localhost:3000";
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/**
 * Owner-generated account invite: the first email submitted is bound to the invite and gets
 * one Supabase magic link. The link is single-use; a second invite must be generated.
 */
export async function sendAccountInviteLink(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const rawEmail = String(form.get("email") ?? "").trim();
  const back = `/join/${token}`;

  const invite = await lookupAccountInvite(token);
  if (invite?.state !== "valid") redirect(`${back}?error=invalid`);
  const wasOpen = !invite.email;
  const email = normalizeEmail(invite.email ?? rawEmail);
  if (!isValidEmail(email)) redirect(`${back}?error=email`);
  if (invite.email && normalizeEmail(invite.email) !== email) {
    redirect(`${back}?error=bound`);
  }

  try {
    await bindAccountInviteEmail(token, email);
  } catch {
    redirect(`${back}?error=bound`);
  }

  const requestHeaders = await headers();
  const callback = new URL(`${siteUrl(requestHeaders)}/auth/callback`);
  callback.searchParams.set("next", `/join/${token}/complete`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: callback.toString(),
    },
  });
  if (error) {
    console.error("invite signInWithOtp failed:", error.message);
    if (wasOpen) await releaseAccountInviteEmail(token, email);
    redirect(`${back}?error=send`);
  }

  redirect(`${back}?sent=1&email=${encodeURIComponent(email)}`);
}
