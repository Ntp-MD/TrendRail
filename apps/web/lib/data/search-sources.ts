import "server-only";

import { getSourceConnections, pickerSources } from "@/lib/data/source-connections";
import { getIntegrationSettings, type IntegrationSettingView } from "@/lib/integrations/settings";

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
  return { statuses, settings, pickerList: pickerSources(statuses, enabled) };
}
