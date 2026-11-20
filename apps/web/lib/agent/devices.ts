import "server-only";

export type DeviceSession = {
  userId: string;
  workspaceId: string | null;
  membershipActive: boolean;
  isOwner: boolean;
};

export type AgentDevice = {
  id: string;
  label: string;
  ownerUserId: string;
  workspaceId: string;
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
  list: () => Promise<AgentDevice[]>;
  session: DeviceSession;
}): Promise<AgentDevice[]> {
  if (!args.session.membershipActive || !args.session.workspaceId) return [];
  const rows = await args.list();
  return rows.filter((row) => row.workspaceId === args.session.workspaceId);
}

/** Revoke authority: the owning account or the workspace owner, never a peer member. */
export async function revokeDeviceForSession(args: {
  lookup: (deviceId: string) => Promise<AgentDevice | null>;
  revoke: (deviceId: string) => Promise<void>;
  session: DeviceSession;
  deviceId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!args.session.membershipActive || !args.session.workspaceId) {
    return { ok: false, reason: "no_membership" };
  }
  const device = await args.lookup(args.deviceId);
  if (!device || device.workspaceId !== args.session.workspaceId) {
    return { ok: false, reason: "not_allowed" };
  }
  if (!args.session.isOwner && device.ownerUserId !== args.session.userId) {
    return { ok: false, reason: "not_allowed" };
  }
  await args.revoke(args.deviceId);
  return { ok: true };
}
