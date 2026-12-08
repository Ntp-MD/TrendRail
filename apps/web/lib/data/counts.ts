import "server-only";

import { cache } from "react";
import { itemsTable } from "@/lib/data/read-tables";
import { getEffectiveIntegrationSettings } from "@/lib/data/search-sources";
import { supabaseAdmin } from "@/lib/supabase/server";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export type Counts = { items: number; sources: number; archive: number; ads: number };

export type CountsRead =
  | { status: "ok"; value: Counts }
  | { status: "empty" }
  | { status: "error" };

type CountsState = { enabledSources: number; result: CountsRead };

/**
 * One read shared by the typed shell contract and the legacy count shim. The
 * enabled-source count is known before the exact item counts, so it survives an
 * unavailable count read for callers that still consume plain counts.
 */
async function readCountsState(): Promise<CountsState> {
  let enabledSources = 0;
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { enabledSources, result: { status: "empty" } };
    try {
      enabledSources = (await getEffectiveIntegrationSettings(workspaceId)).filter(
        (row) => row.enabled,
      ).length;
    } catch {
      return { enabledSources: 0, result: { status: "error" } };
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
    const itemsCount = items.count;
    const archiveCount = archive.count;
    const adsCount = ads.count;
    if (
      items.error ||
      archive.error ||
      ads.error ||
      typeof itemsCount !== "number" ||
      typeof archiveCount !== "number" ||
      typeof adsCount !== "number"
    ) {
      return { enabledSources, result: { status: "error" } };
    }
    return {
      enabledSources,
      result: {
        status: "ok",
        value: {
          items: itemsCount,
          archive: archiveCount,
          ads: adsCount,
          sources: enabledSources,
        },
      },
    };
  } catch {
    return { enabledSources, result: { status: "error" } };
  }
}

/**
 * Typed shell counts: a failed query or an absent/null exact count is not
 * reported as zero collected records.
 */
export async function readCountsResult(): Promise<CountsRead> {
  return (await readCountsState()).result;
}

/**
 * Legacy plain-count shim for Settings, Monitor, and older callers, cached per RSC
 * render. It keeps the Promise<Counts> shape and the independently known enabled-source
 * count; unavailable item counts still fall back to zero here.
 */
export const getCounts = cache(async (): Promise<Counts> => {
  const { enabledSources, result } = await readCountsState();
  return result.status === "ok"
    ? result.value
    : { items: 0, sources: enabledSources, archive: 0, ads: 0 };
});
