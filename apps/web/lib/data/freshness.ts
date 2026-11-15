import "server-only";

import { itemsTable } from "@/lib/data/read-tables";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Latest save time for the "Updated X ago" badge in the live shell. */
export async function latestItemAt(): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from(itemsTable())
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`freshness: ${error.message}`);
  return (data as { created_at?: string } | null)?.created_at ?? null;
}
