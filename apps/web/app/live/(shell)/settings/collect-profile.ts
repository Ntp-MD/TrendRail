"use server";

import { revalidatePath } from "next/cache";
import { collectReachWeb } from "@/lib/collect/agent-reach";
import { mergeItems } from "@/lib/collect/merge";
import {
  collectGnews,
  collectGoogleTrends,
  collectWikipedia,
  collectYoutube,
} from "@/lib/collect/sources";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

export type ProfileCollection = {
  added: number;
  duplicates: number;
  failed: string[];
  skipped: string[];
};

// One saved keyword per request keeps large profiles within the function deadline.
export async function collectProfile(id: string, keyword: string): Promise<ProfileCollection> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("Workspace required");
  if (typeof keyword !== "string" || !keyword.trim() || keyword.length > 256)
    throw new Error("A search keyword of 1–256 characters is required");
  const client = supabaseAdmin();
  const [{ data, error }, settings] = await Promise.all([
    client
      .from("profiles")
      .select("keywords,sources")
      .eq("id", id)
      .eq("workspace_id", scope.workspaceId)
      .maybeSingle(),
    getIntegrationSettings(scope.workspaceId),
  ]);
  if (error || !Array.isArray(data?.keywords) || !data.keywords.includes(keyword))
    throw new Error("Profile keyword unavailable");
  const supported = ["youtube", "gnews", "web", "google_trends", "wikipedia"] as const;
  const ranked = new Set<string>(["google_trends", "wikipedia"]);
  const requested: string[] =
    data.sources == null || (Array.isArray(data.sources) && !data.sources.length)
      ? [...supported]
      : data.sources;
  if (!Array.isArray(requested) || requested.some((id) => typeof id !== "string"))
    throw new Error("Invalid profile sources");
  const enabled = new Set(settings.filter((row) => row.enabled).map((row) => row.sourceId));
  const wildcard = keyword.trim() === "*";
  const selected = supported.filter(
    (source) => requested.includes(source) && enabled.has(source) && (!wildcard || ranked.has(source)),
  );
  const result: ProfileCollection = {
    added: 0,
    duplicates: 0,
    failed: [],
    skipped: [...new Set(requested.filter((id) => !selected.some((source) => source === id)))],
  };
  const batches = await Promise.all(
    selected.map(async (source) => {
      try {
        const batch =
          source === "youtube"
            ? await collectYoutube(keyword, 30)
            : source === "web"
              ? await collectReachWeb(keyword)
              : source === "gnews"
                ? await collectGnews(keyword, 30)
                : source === "google_trends"
                  ? await collectGoogleTrends(keyword)
                  : await collectWikipedia(keyword);
        if (batch.errors.length) throw new Error(batch.errors.join(", "));
        return batch.items;
      } catch (error) {
        result.failed.push(source);
        logEvent("profile_collect_failed", {
          source,
          message: error instanceof Error ? error.message : "source unavailable",
        });
        return [];
      }
    }),
  );
  const items = batches.flat();
  if (items.length) {
    const merged = await mergeItems(items, keyword, scope.workspaceId, scope.ownerId);
    if (merged.errors.length) throw new Error("Collection could not be saved");
    result.added = merged.added;
    result.duplicates = merged.duplicates;
    if (merged.added) revalidatePath("/live", "layout");
  }
  return result;
}
