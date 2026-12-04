import "server-only";

import { cache } from "react";

import { itemsTable } from "@/lib/data/read-tables";
import { supabaseAdmin } from "@/lib/supabase/server";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

/** Latest save time for the "Updated X ago" badge in the live shell. Cached per RSC render. */
export const latestItemAt = cache(async (): Promise<string | null> => {
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin()
    .from(itemsTable())
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`freshness: ${error.message}`);
  return (data as { created_at?: string } | null)?.created_at ?? null;
});
