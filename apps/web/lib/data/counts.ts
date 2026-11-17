import "server-only";

import { cache } from "react";

import { itemsTable } from "@/lib/data/read-tables";
import { MOCK_COUNTS } from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type Counts = { items: number; sources: number; archive: number; ads: number };

/**
 * Sidebar/shell counts, cached per RSC render so Settings and the shared layout reuse one
 * batch instead of issuing two. No arguments: one cache entry per request.
 */
export const getCounts = cache(async (): Promise<Counts> => {
  // Mockup: serve fixture counts, no Supabase.
  if (appVariant() === "mockup") return MOCK_COUNTS;

  const db = supabaseAdmin();
  const workspaceId = await activeWorkspaceId();

  let itemsQuery = db
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .is("archived_at", null);
  let archiveQuery = db
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .not("archived_at", "is", null);
  let adsQuery = db
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .is("archived_at", null)
    .in("source", ["fbads", "ttads"]);
  let sourcesQuery = db
    .from(itemsTable())
    .select("source")
    .is("deleted_at", null)
    .is("archived_at", null);

  if (workspaceId) {
    itemsQuery = itemsQuery.eq("workspace_id", workspaceId);
    archiveQuery = archiveQuery.eq("workspace_id", workspaceId);
    adsQuery = adsQuery.eq("workspace_id", workspaceId);
    sourcesQuery = sourcesQuery.eq("workspace_id", workspaceId);
  }

  const [items, archive, ads, sources] = await Promise.all([
    itemsQuery,
    archiveQuery,
    adsQuery,
    sourcesQuery,
  ]);

  return {
    items: items.count ?? 0,
    archive: archive.count ?? 0,
    ads: ads.count ?? 0,
    sources: new Set((sources.data ?? []).map((row: { source: string }) => row.source)).size || 5,
  };
});
