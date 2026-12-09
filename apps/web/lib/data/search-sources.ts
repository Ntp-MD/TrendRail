import "server-only";

import { getSourceConnections, pickerSources } from "@/lib/data/source-connections";
import { FETCH_SOURCES, type FetchSource, type FetchSourceKey } from "@/lib/data/sources";
import { getIntegrationSettings, type IntegrationSettingView } from "@/lib/integrations/settings";

/** Login-free ad collectors the local Node worker can run in a headless browser. */
export const LOCAL_PUBLIC_AD_SOURCES: FetchSourceKey[] = ["fbads", "ttads"];

/**
 * Local browser collection is opt-in twice: a real development server and the explicit
 * owner flag. Hosted and paired-device routing never consult this gate.
 */
export function localBrowserCollectionEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" && process.env.TRENDRAIL_LOCAL_BROWSER_COLLECTION === "1"
  );
}

export async function getEffectiveIntegrationSettings(
  workspaceId: string | null,
): Promise<IntegrationSettingView[]> {
  return workspaceId ? getIntegrationSettings(workspaceId) : [];
}

export async function getSearchSources(workspaceId: string | null) {
  const [statuses, settings] = await Promise.all([
    getSourceConnections(workspaceId),
    getEffectiveIntegrationSettings(workspaceId),
  ]);
  const enabled = Object.fromEntries(settings.map((row) => [row.sourceId, row.enabled]));
  const basePicker = pickerSources(statuses, enabled);
  if (!localBrowserCollectionEnabled()) {
    return { statuses, settings, pickerList: basePicker, localBrowserSources: [] };
  }

  // The public ad pages need no stored browser session, so the per-source enable switch
  // is the only prerequisite here. Mark them inline for the Search Now server picker;
  // the action routes them to the local worker queue instead of the hosted runner.
  const localAds: FetchSource[] = FETCH_SOURCES.filter(
    (source) => LOCAL_PUBLIC_AD_SOURCES.includes(source.key) && enabled[source.key] === true,
  ).map((source) => ({ ...source, runMode: "inline", setup: "none" }));
  const localByKey = new Map(localAds.map((source) => [source.key, source]));
  const pickerList = basePicker.map((source) => localByKey.get(source.key) ?? source);
  for (const source of localAds) {
    if (!pickerList.some((entry) => entry.key === source.key)) pickerList.push(source);
  }
  return {
    statuses,
    settings,
    pickerList,
    localBrowserSources: localAds.map((source) => source.key),
  };
}
