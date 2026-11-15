import { NextResponse } from "next/server";

import { canAppAccess } from "@/lib/auth/app-access";
import { loginPath, safeNext } from "@/lib/auth/next";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";

export async function GET(request: Request) {
  const url = new URL(request.url);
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
  if (error) {
    return NextResponse.redirect(
      new URL(loginPath({ error: "This login link is invalid or expired.", next }), url.origin),
    );
  }

  // Invite completion happens before the account has a workspace; the complete page checks
  // the invite/email binding itself.
  const inviteCompletion = next.startsWith("/join/") && next.endsWith("/complete");
  if (!inviteCompletion && !(await canAppAccess(data.user?.id, data.user?.email))) {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL(loginPath({ error: "This account does not have access.", next }), url.origin),
    );
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
