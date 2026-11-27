import "server-only";

import { getSourceConnections, pickerSources } from "@/lib/data/source-connections";
import { getIntegrationSettings, type IntegrationSettingView } from "@/lib/integrations/settings";
import { MOCK_INTEGRATION_SETTINGS, MOCK_SOURCE_CONNECTIONS } from "@/lib/mock/fixtures";
import { appVariant } from "@/lib/variant";

export async function getEffectiveIntegrationSettings(
  workspaceId: string | null,
): Promise<IntegrationSettingView[]> {
  if (appVariant() === "mockup") {
    return [...MOCK_INTEGRATION_SETTINGS];
  }
  return workspaceId ? getIntegrationSettings(workspaceId) : [];
}

export async function getSearchSources(workspaceId: string | null) {
  const [statuses, settings] =
    appVariant() === "mockup"
      ? ([MOCK_SOURCE_CONNECTIONS, MOCK_INTEGRATION_SETTINGS] as const)
      : await Promise.all([
          getSourceConnections(workspaceId),
          getEffectiveIntegrationSettings(workspaceId),
        ]);
  const enabled = Object.fromEntries(settings.map((row) => [row.sourceId, row.enabled]));
  return { statuses, settings, pickerList: pickerSources(statuses, enabled) };
}
