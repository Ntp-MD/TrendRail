import "server-only";

import { isOwner } from "@/lib/auth/owner";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";

/** Platform owner (account invite + deployment-level actions). */
export async function requirePlatformOwner() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isOwner(user.id)) throw new Error("platform owner only");
  return user;
}
