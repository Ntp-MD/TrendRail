import "server-only";

import { randomUUID } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/server";

/**
 * Give a verified new account its own empty data bucket. Idempotent: an account that already
 * owns an active workspace is not given a second one by an invite completion.
 */
export async function hasActiveOwnedWorkspace(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("workspaces")
    .select("id")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`workspace lookup: ${error.message}`);
  return Boolean(data);
}

export async function ensurePersonalWorkspace(
  userId: string,
  name = "My workspace",
): Promise<string> {
  const db = supabaseAdmin();
  const { data: existing, error: existingError } = await db
    .from("workspaces")
    .select("id")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (existingError) throw new Error(`workspace lookup: ${existingError.message}`);
  if (existing) return (existing as { id: string }).id;

  const { data, error } = await db
    .from("workspaces")
    .insert({ name, slug: `workspace-${randomUUID()}`, owner_id: userId })
    .select("id")
    .single();
  if (error) throw new Error(`workspace create: ${error.message}`);
  return (data as { id: string }).id;
}
