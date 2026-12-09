"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import {
  collectGnews,
  collectGoogleTrends,
  collectWeb,
  collectWikipedia,
  collectYoutube,
} from "@/lib/collect/sources";
import { WEB_SEARCH_DEV_ONLY } from "@/lib/data/sources";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

export type SourceProbeEntry = {
  source: string;
  ok: boolean;
  count: number;
  error: string | null;
};

export type SourceProbeResult = {
  checked: SourceProbeEntry[];
  skipped: string[];
};

const PROBEABLE_SOURCES = ["youtube", "gnews", "web", "google_trends", "wikipedia"] as const;
type ProbeableSource = (typeof PROBEABLE_SOURCES)[number];

const PROBE_RUNNERS: Record<
  ProbeableSource,
  () => Promise<{ items: unknown[]; errors: string[] }>
> = {
  youtube: () => collectYoutube("news", 7),
  gnews: () => collectGnews("news", 7),
  web: () => collectWeb("news"),
  google_trends: () => collectGoogleTrends("*"),
  wikipedia: () => collectWikipedia("*"),
};

/** Web search is wired only behind the local development gate. */
function probeableInRuntime(source: ProbeableSource): boolean {
  return source !== "web" || WEB_SEARCH_DEV_ONLY;
}

/** Run a read-only upstream check for one inline source without touching items or jobs. */
async function probeSource(source: ProbeableSource): Promise<SourceProbeEntry> {
  try {
    const batch = await PROBE_RUNNERS[source]();
    if (batch.errors.length) {
      return {
        source,
        ok: false,
        count: 0,
        error: batch.errors.join("; ").slice(0, 300),
      };
    }
    return { source, ok: true, count: batch.items.length, error: null };
  } catch (error) {
    return {
      source,
      ok: false,
      count: 0,
      error: (error instanceof Error ? error.message : "source unavailable").slice(0, 300),
    };
  }
}

/**
 * Probe every enabled web source live (read-only) and record the outcome in
 * `source_status` so `/live/sources` reflects real endpoint health without inserting items.
 */
export async function testEnabledSources(): Promise<SourceProbeResult> {
  assertWritable();
  await requireWorkspacePermission("sources.manage");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace membership required");

  const settings = await getIntegrationSettings(scope.workspaceId);
  const enabledIds = new Set(settings.filter((row) => row.enabled).map((row) => row.sourceId));
  const targets = PROBEABLE_SOURCES.filter(
    (source) => enabledIds.has(source) && probeableInRuntime(source),
  );
  const skipped = [...enabledIds].filter(
    (id) => !PROBEABLE_SOURCES.some((source) => source === id && probeableInRuntime(source)),
  );

  const checked = await Promise.all(targets.map((source) => probeSource(source)));
  if (checked.length > 0) {
    const checkedAt = new Date().toISOString();
    const rows = checked.map((entry) => ({
      user_id: scope.ownerId,
      workspace_id: scope.workspaceId,
      source: entry.source,
      checked_at: checkedAt,
      ok: entry.ok,
      count: entry.count,
      error: entry.error,
    }));
    const { error } = await supabaseAdmin()
      .from("source_status")
      .upsert(rows, { onConflict: "workspace_id,source" });
    if (error) throw new Error(error.message);
    revalidatePath("/live/sources");
  }

  return { checked, skipped };
}
