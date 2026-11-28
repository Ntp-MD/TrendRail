import "server-only";

import { cache } from "react";
import { itemsTable } from "@/lib/data/read-tables";
import { getEffectiveIntegrationSettings } from "@/lib/data/search-sources";
import { MOCK_COUNTS } from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type Counts = { items: number; sources: number; archive: number; ads: number };

export type CountsRead =
  | { status: "ok"; value: Counts }
  | { status: "empty" }
  | { status: "error" };

/** Typed shell counts: a failed query is not reported as zero collected records. */
export async function readCountsResult(): Promise<CountsRead> {
  const preview = appVariant() === "mockup";
  try {
    const workspaceId = preview ? null : await activeWorkspaceId();
    if (!preview && !workspaceId) return { status: "empty" };
    let enabledSources: number;
    try {
      enabledSources = (await getEffectiveIntegrationSettings(workspaceId)).filter(
        (row) => row.enabled,
      ).length;
    } catch {
      return { status: "error" };
    }
    if (preview) {
      return { status: "ok", value: { ...MOCK_COUNTS, sources: enabledSources } };
    }

    const db = supabaseAdmin();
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
    if (workspaceId) {
      itemsQuery = itemsQuery.eq("workspace_id", workspaceId);
      archiveQuery = archiveQuery.eq("workspace_id", workspaceId);
      adsQuery = adsQuery.eq("workspace_id", workspaceId);
    }
    const [items, archive, ads] = await Promise.all([itemsQuery, archiveQuery, adsQuery]);
    if (items.error || archive.error || ads.error) return { status: "error" };
    return {
      status: "ok",
      value: {
        items: items.count ?? 0,
        archive: archive.count ?? 0,
        ads: ads.count ?? 0,
        sources: enabledSources,
      },
    };
  } catch {
    return { status: "error" };
  }
}

/**
 * Sidebar/shell counts, cached per RSC render so Settings and the shared layout reuse one
 * batch instead of issuing two. No arguments: one cache entry per request.
 */
export const getCounts = cache(async (): Promise<Counts> => {
  const result = await readCountsResult();
  return result.status === "ok" ? result.value : { items: 0, sources: 0, archive: 0, ads: 0 };
});
