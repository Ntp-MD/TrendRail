import "server-only";

import { cache } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { appVariant, isOpenAccess } from "@/lib/variant";

export type VerifiedUser = {
  id: string | null;
  email: string;
  name: string;
};

const EMPTY_USER: VerifiedUser = { id: null, email: "", name: "" };

function metadataName(metadata: Record<string, unknown> | undefined, email: string): string {
  return (
    (typeof metadata?.full_name === "string" && metadata.full_name) ||
    (typeof metadata?.name === "string" && metadata.name) ||
    email.split("@")[0] ||
    ""
  );
}

/**
 * One verified `auth.getUser()` per RSC render, shared by the shell, workspace context and
 * Settings. Request-scoped via React `cache`; the cookie-bound auth client stays per request.
 * A failed lookup returns EMPTY (fail closed) — callers keep their own fallback behavior.
 */
export const getVerifiedUser = cache(async (): Promise<VerifiedUser> => {
  if (appVariant() === "mockup") return EMPTY_USER;
  // Open access has no sessions: every visitor acts as the shared configured owner,
  // so all downstream workspace and quota checks keep working unchanged.
  if (appVariant() === "prod" && isOpenAccess()) {
    const ownerId = process.env.SUPABASE_USER_ID;
    if (!ownerId) return EMPTY_USER;
    return { id: ownerId, email: "", name: "Open access" };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return EMPTY_USER;
    const metadata = user.user_metadata as Record<string, unknown> | undefined;
    const email = user.email ?? "";
    return { id: user.id, email, name: metadataName(metadata, email) || "Account" };
  } catch {
    return EMPTY_USER;
  }
});
