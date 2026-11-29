import "server-only";

import type { SourceState } from "./source-state";

export type DeviceSession = {
  userId: string;
  workspaceId: string | null;
  membershipActive: boolean;
  isOwner: boolean;
};

export type AgentDeviceSource = {
  source: string;
  state: SourceState;
  reasonCode: string;
  verifiedAt: string | null;
};

export type AgentDevice = {
  id: string;
  label: string;
  ownerUserId: string;
  workspaceId: string;
  paused: boolean;
  revoked: boolean;
  lastSeenAt: string | null;
  appVersion: string;
  sources: AgentDeviceSource[];
};

/** Assert that a named device belongs to the requester's active workspace. */
export async function assertDeviceForSession(
  deviceId: string,
  session: DeviceSession,
  lookup: (id: string) => Promise<AgentDevice | null>,
): Promise<void> {
  const device = await lookup(deviceId);
  const allowed = await listDevicesForSession({
    list: async () => (device ? [device] : []),
    session,
  });
  if (!allowed.length) throw new Error("device not allowed");
}

/** List only devices bound to the active workspace; no membership means no read. */
export async function listDevicesForSession(args: {
  list: (workspaceId: string) => Promise<AgentDevice[]>;
  session: DeviceSession;
}): Promise<AgentDevice[]> {
  if (!args.session.membershipActive || !args.session.workspaceId) return [];
  const rows = await args.list(args.session.workspaceId);
  return rows.filter((row) => row.workspaceId === args.session.workspaceId);
}

/** Revoke authority: the owning account or the workspace owner, never a peer member. */
export async function revokeDeviceForSession(args: {
  lookup: (deviceId: string) => Promise<AgentDevice | null>;
  revoke: (deviceId: string) => Promise<void>;
  session: DeviceSession;
  deviceId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const allowed = await canManageDevice(args.session, args.deviceId, args.lookup);
  if (!allowed.ok) return allowed;
  await args.revoke(args.deviceId);
  return { ok: true };
}

/** Pause/resume: same authority as revoke; a paused device stops claiming new work. */
export async function setDevicePausedForSession(args: {
  lookup: (deviceId: string) => Promise<AgentDevice | null>;
  setPaused: (deviceId: string, paused: boolean) => Promise<void>;
  session: DeviceSession;
  deviceId: string;
  paused: boolean;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const allowed = await canManageDevice(args.session, args.deviceId, args.lookup);
  if (!allowed.ok) return allowed;
  await args.setPaused(args.deviceId, args.paused);
  return { ok: true };
}

async function canManageDevice(
  session: DeviceSession,
  deviceId: string,
  lookup: (id: string) => Promise<AgentDevice | null>,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!session.membershipActive || !session.workspaceId) {
    return { ok: false, reason: "no_membership" };
  }
  const device = await lookup(deviceId);
  if (!device || device.workspaceId !== session.workspaceId || device.revoked) {
    return { ok: false, reason: "not_allowed" };
  }
  if (!session.isOwner && device.ownerUserId !== session.userId) {
    return { ok: false, reason: "not_allowed" };
  }
  return { ok: true };
}
