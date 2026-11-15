"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { canAppAccess } from "@/lib/auth/app-access";
import { DEFAULT_NEXT, loginPath, safeNext } from "@/lib/auth/next";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { appVariant } from "@/lib/variant";

function siteUrl(requestHeaders: Headers): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");

  const host = requestHeaders.get("host");
  if (!host) return "http://localhost:3000";
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function signInWithGoogle(form: FormData): Promise<void> {
  const variant = appVariant();
  if (variant !== "prod") redirect(variant === "mockup" ? "/" : "/live");

  const next = safeNext(form.get("next"));
  if (process.env.GOOGLE_LOGIN_ENABLED !== "1") {
    redirect(
      loginPath({
        error: "Google sign-in is temporarily unavailable. Use your password.",
        next,
      }),
    );
  }
  const requestHeaders = await headers();
  const callback = new URL(`${siteUrl(requestHeaders)}/auth/callback`);
  if (next !== DEFAULT_NEXT) callback.searchParams.set("next", next);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callback.toString(),
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data.url) {
    console.error("signInWithOAuth failed:", error?.message ?? "missing redirect URL");
    redirect(
      loginPath({
        error: "Google sign-in is unavailable right now. Use email instead.",
        next,
      }),
    );
  }

  redirect(data.url);
}

export async function requestPasswordReset(form: FormData): Promise<void> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!email.includes("@")) {
    redirect(loginPath({ error: "Enter a valid email address." }));
  }

  const requestHeaders = await headers();
  const callback = new URL(`${siteUrl(requestHeaders)}/auth/callback`);
  callback.searchParams.set("next", "/live/settings");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: callback.toString(),
  });
  if (error) {
    console.error("resetPasswordForEmail failed:", error.message);
    redirect(loginPath({ error: "Could not send the reset link. Try again." }));
  }
  redirect(loginPath({ reset: true }));
}

export async function signInWithPassword(form: FormData): Promise<void> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = safeNext(form.get("next"));

  if (!email || !password) {
    redirect(loginPath({ error: "Enter email and password.", password: true, next }));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    console.error("signInWithPassword failed:", error.message);
    redirect(loginPath({ error: "Invalid email or password.", password: true, next }));
  }

  if (!(await canAppAccess(data.user?.id, data.user?.email))) {
    await supabase.auth.signOut({ scope: "local" });
    redirect(
      loginPath({
        error: "This account does not have access. Ask the owner for an invite.",
        password: true,
        next,
      }),
    );
  }

  redirect(next);
}
