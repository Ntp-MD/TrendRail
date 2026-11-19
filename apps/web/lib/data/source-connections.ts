import "server-only";

import { FETCH_SOURCES, type FetchSource } from "@/lib/data/sources";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

export type ConnectionStatus = "connected" | "needs_setup" | "disconnected";

export type SourceConnections = Record<string, ConnectionStatus>;

const STATUSES: ConnectionStatus[] = ["connected", "needs_setup", "disconnected"];

/**
 * Workspace-level connection states reported by the local worker.
 * Mockup never calls Supabase; a missing workspace fails closed to an empty map.
 */
export async function getSourceConnections(workspaceId: string | null): Promise<SourceConnections> {
  if (appVariant() === "mockup" || !workspaceId) return {};
  try {
    const { data, error } = await supabaseAdmin()
      .from("source_connections")
      .select("source_id,status")
      .eq("workspace_id", workspaceId);
    if (error || !data) return {};
    const result: SourceConnections = {};
    for (const row of data as { source_id: string; status: string }[]) {
      if (STATUSES.includes(row.status as ConnectionStatus)) {
        result[row.source_id] = row.status as ConnectionStatus;
      }
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * Search Now picker list: no-setup inline sources plus any source the worker
 * reports as connected. Pure so it can be derived from fixtures in the mockup.
 */
export function pickerSources(
  statuses: SourceConnections,
  enabled?: Record<string, boolean>,
): FetchSource[] {
  return FETCH_SOURCES.filter(
    (source) =>
      ((source.setup === "none" && source.runMode !== "collector") ||
        statuses[source.key] === "connected") &&
      // Unlisted (and the one-argument default) stay enabled: current behavior is preserved.
      enabled?.[source.key] !== false,
  );
}
