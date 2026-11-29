import { NextResponse } from "next/server";

import { canAppAccess } from "@/lib/auth/app-access";
import { isWorkspaceInvitePath, loginPath, safeNext } from "@/lib/auth/next";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { appVariant } from "@/lib/variant-core";
import { lookupAccountInvite } from "@/lib/workspaces/invites";
import { normalizeEmail } from "@/lib/workspaces/invites-core";

function inviteTokenFromNext(next: string): string | null {
  const match = /^\/join\/([A-Za-z0-9_-]+)\/complete$/.exec(next);
  return match?.[1] ?? null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (appVariant() === "mockup") return NextResponse.redirect(new URL("/", url.origin));
  const next = safeNext(url.searchParams.get("next"));

  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) {
    return NextResponse.redirect(new URL(loginPath({ error: providerError, next }), url.origin));
  }

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const otpType = url.searchParams.get("type");
  if (!code && !(tokenHash && otpType)) {
    return NextResponse.redirect(
      new URL(loginPath({ error: "Missing login code.", next }), url.origin),
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: otpType as "magiclink" });
  const inviteToken = inviteTokenFromNext(next);
  if (error) {
    const target = inviteToken
      ? new URL(`/join/${inviteToken}?error=session`, url.origin)
      : new URL(loginPath({ error: "This login link is invalid or expired.", next }), url.origin);
    return NextResponse.redirect(target);
  }

  // Invite completion happens before the account has a workspace. Verify that this session's
  // verified email is the one bound to the invite before skipping the membership gate.
  if (inviteToken) {
    const invite = await lookupAccountInvite(inviteToken);
    const email = data.user?.email ?? "";
    if (
      invite?.state !== "valid" ||
      !invite.email ||
      normalizeEmail(invite.email) !== normalizeEmail(email)
    ) {
      await supabase.auth.signOut({ scope: "local" });
      return NextResponse.redirect(new URL(`/join/${inviteToken}?error=bound`, url.origin));
    }
    return NextResponse.redirect(new URL(next, url.origin));
  }

  if (!isWorkspaceInvitePath(next) && !(await canAppAccess(data.user?.id))) {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL(loginPath({ error: "This account does not have access.", next }), url.origin),
    );
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
