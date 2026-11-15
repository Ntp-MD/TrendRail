import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

/**
 * Membership gate for invited accounts when PART B workspaces are enabled. The owner is
 * handled separately; this only checks active memberships in a non-archived workspace.
 */
export async function isWorkspaceMember(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data, error } = await supabaseAdmin()
      .from("workspace_members")
      .select("workspace_id,status,workspaces(deleted_at)")
      .eq("user_id", userId)
      .eq("status", "active");
    if (error) return false;
    return ((data ?? []) as unknown as { workspaces: { deleted_at: string | null } | null }[]).some(
      (row) => Boolean(row.workspaces && !row.workspaces.deleted_at),
    );
  } catch {
    // Schema not applied yet or Supabase unavailable: fail closed.
    return false;
  }
}
