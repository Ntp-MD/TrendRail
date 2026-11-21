import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import type { AgentDevice, AgentDeviceSource } from "./devices";
import { isSourceState, sourceReasonCode } from "./source-state";

/** Map one `agent_source_connections` row into the view model the manager renders. */
export function mapAgentSource(row: Record<string, unknown>): AgentDeviceSource {
  const state = String(row.state ?? "unknown");
  return {
    source: String(row.source ?? ""),
    state: isSourceState(state) ? state : "unknown",
    reasonCode: sourceReasonCode(row.reason_code),
    verifiedAt: typeof row.verified_at === "string" ? row.verified_at : null,
  };
}

/** Map one `agent_devices` row plus its per-device readiness into a manager row. */
export function mapAgentDevice(
  row: Record<string, unknown>,
  sources: AgentDeviceSource[],
): AgentDevice {
  return {
    id: String(row.id),
    label: String(row.label ?? "—"),
    ownerUserId: String(row.user_id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    paused: Boolean(row.paused),
    revoked: Boolean(row.revoked_at),
    lastSeenAt: typeof row.last_seen_at === "string" ? row.last_seen_at : null,
    appVersion: String(row.app_version ?? ""),
    sources,
  };
}

async function readAgentSourceConnections(
  deviceIds: string[],
): Promise<Map<string, AgentDeviceSource[]>> {
  const byDevice = new Map<string, AgentDeviceSource[]>();
  if (!deviceIds.length) return byDevice;
  const { data, error } = await supabaseAdmin()
    .from("agent_source_connections")
    .select("device_id,source,state,reason_code,verified_at")
    .in("device_id", deviceIds);
  if (error) return byDevice;
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const deviceId = String(row.device_id ?? "");
    byDevice.set(deviceId, [...(byDevice.get(deviceId) ?? []), mapAgentSource(row)]);
  }
  return byDevice;
}

/** All devices with their per-device readiness; callers scope this by workspace. */
export async function listAgentDevices(): Promise<AgentDevice[]> {
  const { data, error } = await supabaseAdmin()
    .from("agent_devices")
    .select("id,label,user_id,workspace_id,paused,revoked_at,last_seen_at,app_version");
  if (error) return [];
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const sources = await readAgentSourceConnections(rows.map((row) => String(row.id)));
  return rows.map((row) => mapAgentDevice(row, sources.get(String(row.id)) ?? []));
}

/** One device by id; used by the server actions that re-check authority before a write. */
export async function findAgentDevice(deviceId: string): Promise<AgentDevice | null> {
  const { data, error } = await supabaseAdmin()
    .from("agent_devices")
    .select("id,label,user_id,workspace_id,paused,revoked_at,last_seen_at,app_version")
    .eq("id", deviceId)
    .maybeSingle();
  if (error || !data) return null;
  const sources = await readAgentSourceConnections([deviceId]);
  return mapAgentDevice(data as Record<string, unknown>, sources.get(deviceId) ?? []);
}
