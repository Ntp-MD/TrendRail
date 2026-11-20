import "server-only";

export type DeviceSession = {
  userId: string;
  workspaceId: string | null;
  membershipActive: boolean;
  isOwner: boolean;
};

type DeviceRow = { id: string; ownerUserId: string; workspaceId: string };

/** Revoke authority: the owning account or the workspace owner, never a peer member. */
export async function revokeDeviceForSession(args: {
  lookup: (deviceId: string) => Promise<DeviceRow | null>;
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
