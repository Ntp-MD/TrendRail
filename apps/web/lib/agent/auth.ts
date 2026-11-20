import "server-only";

import { createHash, randomBytes, randomInt } from "node:crypto";

import spec from "../../../../backend/device_agent/protocol.json";

type PairingRow = {
  codeHash: string;
  secretHash: string;
  label: string;
  expiresAt: number;
  approved: boolean;
  consumed: boolean;
  exchanged?: boolean;
  userId?: string;
  workspaceId?: string;
  deviceId?: string;
};

type DeviceRow = {
  id: string;
  userId: string;
  workspaceId: string;
  label: string;
  revoked: boolean;
};

type TokenRow = {
  tokenHash: string;
  deviceId: string;
  userId: string;
  workspaceId: string;
  expiresAt: number;
  revoked: boolean;
};

export type AgentStore = {
  pairings: Map<string, PairingRow>;
  devices: Map<string, DeviceRow>;
  tokens: Map<string, TokenRow>;
};

export type AgentScope = { deviceId: string; userId: string; workspaceId: string };

const hash = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Injected storage and clock keep expiry/replay tests deterministic and offline. */
export function createAgentAuth(store: AgentStore, now: () => number = Date.now) {
  const pairingTtl = spec.limits.pairing_expiry_seconds * 1000;
  const tokenTtl = spec.limits.access_token_ttl_seconds * 1000;

  function startPairing(label: string) {
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const pollingSecret = randomBytes(24).toString("base64url");
    const expiresAt = now() + pairingTtl;
    store.pairings.set(hash(code), {
      codeHash: hash(code),
      secretHash: hash(pollingSecret),
      label,
      expiresAt,
      approved: false,
      consumed: false,
    });
    return {
      code,
      pollingSecret,
      expiresAt,
      expiresInSeconds: spec.limits.pairing_expiry_seconds,
      verificationPath: "/join/device",
    };
  }

  function approvePairing(
    code: string,
    scope: { userId: string; workspaceId: string; deviceId: string },
  ): AgentScope {
    const row = store.pairings.get(hash(code));
    if (!row) throw new Error("invalid pairing code");
    if (now() >= row.expiresAt) throw new Error("pairing code expired");
    if (row.consumed) throw new Error("pairing code already consumed");
    row.approved = true;
    row.consumed = true;
    row.userId = scope.userId;
    row.workspaceId = scope.workspaceId;
    row.deviceId = scope.deviceId;
    store.devices.set(scope.deviceId, {
      id: scope.deviceId,
      userId: scope.userId,
      workspaceId: scope.workspaceId,
      label: row.label,
      revoked: false,
    });
    return scope;
  }

  function exchangeToken(pollingSecret: string) {
    const row = [...store.pairings.values()].find((p) => p.secretHash === hash(pollingSecret));
    if (!row) throw new Error("invalid polling secret");
    if (now() >= row.expiresAt) throw new Error("pairing expired");
    if (!row.approved || !row.userId || !row.workspaceId || !row.deviceId) {
      throw new Error("pairing is not approved");
    }
    if (row.exchanged) throw new Error("pairing already consumed");
    const token = randomBytes(32).toString("base64url");
    const expiresAt = now() + tokenTtl;
    row.exchanged = true;
    store.tokens.set(hash(token), {
      tokenHash: hash(token),
      deviceId: row.deviceId,
      userId: row.userId,
      workspaceId: row.workspaceId,
      expiresAt,
      revoked: false,
    });
    return { token, expiresAt, expiresInSeconds: spec.limits.access_token_ttl_seconds };
  }

  function verifyToken(token: string): AgentScope {
    const row = store.tokens.get(hash(token));
    if (!row) throw new Error("invalid device token");
    if (row.revoked || store.devices.get(row.deviceId)?.revoked) {
      throw new Error("device revoked");
    }
    if (now() >= row.expiresAt) throw new Error("device token expired");
    return { deviceId: row.deviceId, userId: row.userId, workspaceId: row.workspaceId };
  }

  function revokeDevice(deviceId: string): void {
    const device = store.devices.get(deviceId);
    if (device) device.revoked = true;
    for (const token of store.tokens.values()) {
      if (token.deviceId === deviceId) token.revoked = true;
    }
  }

  return { startPairing, approvePairing, exchangeToken, verifyToken, revokeDevice };
}
