"use server";

import { revalidatePath } from "next/cache";

import { findAgentDevice } from "@/lib/agent/device-store";
import {
  type DeviceSession,
  revokeDeviceForSession,
  setDevicePausedForSession,
} from "@/lib/agent/devices";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";

/**
 * Device management server actions. The session is rebuilt on the server for every
 * post, and the shared helpers re-check that the device belongs to the active
 * workspace and that the poster owns it (or owns the workspace) before the write.
 */
async function sessionForAction(): Promise<DeviceSession> {
  const user = await getVerifiedUser();
  if (!user.id) throw new Error("not authenticated");
  const context = await getWorkspaceContext();
  return {
    userId: user.id,
    workspaceId: context.workspace?.workspaceId ?? null,
    membershipActive: Boolean(context.enabled && context.workspace),
    isOwner: Boolean(context.workspace?.isOwner),
  };
}

async function revokeDevice(deviceId: string): Promise<void> {
  const { error } = await supabaseAdmin().rpc("agent_revoke_device", {
    p_device: deviceId,
    p_now: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

async function pauseDevice(deviceId: string, paused: boolean): Promise<void> {
  const { error } = await supabaseAdmin().rpc("agent_set_device_paused", {
    p_device: deviceId,
    p_paused: paused,
    p_now: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function setAgentDevicePaused(formData: FormData): Promise<void> {
  assertWritable();
  const deviceId = String(formData.get("id") ?? "").trim();
  if (!deviceId) throw new Error("device id missing");
  const result = await setDevicePausedForSession({
    lookup: findAgentDevice,
    setPaused: pauseDevice,
    session: await sessionForAction(),
    deviceId,
    paused: String(formData.get("paused") ?? "") === "1",
  });
  if (!result.ok) throw new Error("device not allowed");
  await flashToast("อัปเดตสถานะอุปกรณ์แล้ว");
  revalidatePath("/live/settings");
}

export async function revokeAgentDevice(formData: FormData): Promise<void> {
  assertWritable();
  const deviceId = String(formData.get("id") ?? "").trim();
  if (!deviceId) throw new Error("device id missing");
  const result = await revokeDeviceForSession({
    lookup: findAgentDevice,
    revoke: revokeDevice,
    session: await sessionForAction(),
    deviceId,
  });
  if (!result.ok) throw new Error("device not allowed");
  await flashToast("เพิกถอนอุปกรณ์แล้ว");
  revalidatePath("/live/settings");
}
