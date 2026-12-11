import "server-only";

import { isOwner } from "@/lib/auth/owner";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";

/**
 * Strict owner session for the `/admin` surface.
 *
 * This gate calls `auth.getUser()` directly and NEVER honors Open Access:
 * in open-access deployments every visitor acts as the shared owner for the
 * app shell (see `getVerifiedUser`), but that synthetic owner must not unlock
 * the owner console or any `/api/admin/*` route. Only a real Supabase session
 * whose user id matches `SUPABASE_USER_ID` qualifies.
 */
export type StrictOwnerUser = {
  id: string;
  email: string | null;
};

export type StrictOwnerSession =
  | { status: "unauthenticated" }
  | { status: "forbidden"; user: StrictOwnerUser }
  | { status: "owner"; user: StrictOwnerUser };

/** Classify a verified `auth.getUser()` result. Pure; used by the gate below. */
export function strictOwnerSessionFromUser(
  user: StrictOwnerUser | null | undefined,
): StrictOwnerSession {
  if (!user?.id) return { status: "unauthenticated" };
  const ownerUser: StrictOwnerUser = { id: user.id, email: user.email ?? null };
  return isOwner(user.id)
    ? { status: "owner", user: ownerUser }
    : { status: "forbidden", user: ownerUser };
}

export async function getStrictOwnerSession(): Promise<StrictOwnerSession> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "unauthenticated" };
    return strictOwnerSessionFromUser({ id: user.id, email: user.email ?? null });
  } catch {
    // Fail closed: a broken auth read is never treated as the owner.
    return { status: "unauthenticated" };
  }
}

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

/**
 * Route-handler mapping for `/api/admin/*`: 401 when unauthenticated, 403
 * when signed in as a non-owner, null when the strict owner gate passes.
 */
export function strictOwnerGateResponse(session: StrictOwnerSession): Response | null {
  if (session.status === "unauthenticated") {
    return Response.json(
      { ok: false, error: "unauthenticated" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (session.status !== "owner") {
    return Response.json(
      { ok: false, error: "forbidden" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}
