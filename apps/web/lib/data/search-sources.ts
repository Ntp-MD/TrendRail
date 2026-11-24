import "server-only";

import { cookies } from "next/headers";
import { getSourceConnections, pickerSources } from "@/lib/data/source-connections";
import { SOURCE_ROADMAP } from "@/lib/data/sources";
import { getIntegrationSettings, type IntegrationSettingView } from "@/lib/integrations/settings";
import { MOCK_INTEGRATION_SETTINGS, MOCK_SOURCE_CONNECTIONS } from "@/lib/mock/fixtures";
import { previewSourceCookie } from "@/lib/mock/source-cookie";
import { appVariant } from "@/lib/variant";

async function previewSettings() {
  const jar = await cookies();
  const statuses = { ...MOCK_SOURCE_CONNECTIONS };
  const settings = new Map<string, IntegrationSettingView>(
    MOCK_INTEGRATION_SETTINGS.map((row) => [row.sourceId, row]),
  );
  for (const { id, setup } of SOURCE_ROADMAP) {
    const flag = jar.get(previewSourceCookie(id, "enabled"))?.value;
    if (flag === "1" || flag === "0") {
      settings.set(id, {
        sourceId: id,
        enabled: flag === "1",
        keyHint: settings.get(id)?.keyHint ?? null,
      });
    }
    if (setup === "session" && jar.get(previewSourceCookie(id, "connected"))?.value === "1") {
      statuses[id] = "connected";
    }
  }
  return [statuses, [...settings.values()]] as const;
}

/** Effective enable flags for one workspace; the mockup applies its cookie overrides. */
export async function getEffectiveIntegrationSettings(
  workspaceId: string | null,
): Promise<IntegrationSettingView[]> {
  if (appVariant() === "mockup") {
    const [, settings] = await previewSettings();
    return [...settings];
  }
  return workspaceId ? getIntegrationSettings(workspaceId) : [];
}

export async function getSearchSources(workspaceId: string | null) {
  const [statuses, settings] =
    appVariant() === "mockup"
      ? await previewSettings()
      : await Promise.all([
          getSourceConnections(workspaceId),
          getEffectiveIntegrationSettings(workspaceId),
        ]);
  const enabled = Object.fromEntries(settings.map((row) => [row.sourceId, row.enabled]));
  return { statuses, settings, pickerList: pickerSources(statuses, enabled) };
}
