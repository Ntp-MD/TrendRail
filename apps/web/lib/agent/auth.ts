import "server-only";

import { createHash, randomBytes, randomInt } from "node:crypto";

import spec from "../../../../backend/device_agent/protocol.json";

export type PairingRow = {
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

export type DeviceRow = {
  id: string;
  userId: string;
  workspaceId: string;
  label: string;
  revoked: boolean;
};

export type TokenRow = {
  tokenHash: string;
  deviceId: string;
  userId: string;
  workspaceId: string;
  expiresAt: number;
  revoked: boolean;
};

export type AgentStore = {
  getPairingByCodeHash(hash: string): Promise<PairingRow | null>;
  getPairingBySecretHash(hash: string): Promise<PairingRow | null>;
  savePairing(row: PairingRow): Promise<void>;
  getDevice(id: string): Promise<DeviceRow | null>;
  saveDevice(row: DeviceRow): Promise<void>;
  listTokensByDevice(deviceId: string): Promise<TokenRow[]>;
  getTokenByHash(hash: string): Promise<TokenRow | null>;
  saveToken(row: TokenRow): Promise<void>;
};

export type AgentScope = { deviceId: string; userId: string; workspaceId: string };

const hash = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Async adapter over Maps, used by fixtures and by an in-process fallback. */
export function createMemoryAgentStore(maps: {
  pairings: Map<string, PairingRow>;
  devices: Map<string, DeviceRow>;
  tokens: Map<string, TokenRow>;
}): AgentStore {
  return {
    async getPairingByCodeHash(value) {
      return maps.pairings.get(value) ?? null;
    },
    async getPairingBySecretHash(value) {
      return [...maps.pairings.values()].find((row) => row.secretHash === value) ?? null;
    },
    async savePairing(row) {
      maps.pairings.set(row.codeHash, row);
    },
    async getDevice(id) {
      return maps.devices.get(id) ?? null;
    },
    async saveDevice(row) {
      maps.devices.set(row.id, row);
    },
    async listTokensByDevice(deviceId) {
      return [...maps.tokens.values()].filter((row) => row.deviceId === deviceId);
    },
    async getTokenByHash(value) {
      return maps.tokens.get(value) ?? null;
    },
    async saveToken(row) {
      maps.tokens.set(row.tokenHash, row);
    },
  };
}

/** Injected async storage and clock keep expiry/replay tests deterministic and offline. */
export function createAgentAuth(store: AgentStore, now: () => number = Date.now) {
  const pairingTtl = spec.limits.pairing_expiry_seconds * 1000;
  const tokenTtl = spec.limits.access_token_ttl_seconds * 1000;

  async function startPairing(label: string) {
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const pollingSecret = randomBytes(24).toString("base64url");
    const expiresAt = now() + pairingTtl;
    await store.savePairing({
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

  async function approvePairing(
    code: string,
    scope: { userId: string; workspaceId: string; deviceId: string },
  ): Promise<AgentScope> {
    const row = await store.getPairingByCodeHash(hash(code));
    if (!row) throw new Error("invalid pairing code");
    if (now() >= row.expiresAt) throw new Error("pairing code expired");
    if (row.consumed) throw new Error("pairing code already consumed");
    row.approved = true;
    row.consumed = true;
    row.userId = scope.userId;
    row.workspaceId = scope.workspaceId;
    row.deviceId = scope.deviceId;
    await store.savePairing(row);
    await store.saveDevice({
      id: scope.deviceId,
      userId: scope.userId,
      workspaceId: scope.workspaceId,
      label: row.label,
      revoked: false,
    });
    return scope;
  }

  async function exchangeToken(pollingSecret: string) {
    const row = await store.getPairingBySecretHash(hash(pollingSecret));
    if (!row) throw new Error("invalid polling secret");
    if (now() >= row.expiresAt) throw new Error("pairing expired");
    if (!row.approved || !row.userId || !row.workspaceId || !row.deviceId) {
      throw new Error("pairing is not approved");
    }
    if (row.exchanged) throw new Error("pairing already consumed");
    const token = randomBytes(32).toString("base64url");
    const expiresAt = now() + tokenTtl;
    row.exchanged = true;
    await store.savePairing(row);
    await store.saveToken({
      tokenHash: hash(token),
      deviceId: row.deviceId,
      userId: row.userId,
      workspaceId: row.workspaceId,
      expiresAt,
      revoked: false,
    });
    return { token, expiresAt, expiresInSeconds: spec.limits.access_token_ttl_seconds };
  }

  async function verifyToken(token: string): Promise<AgentScope> {
    const row = await store.getTokenByHash(hash(token));
    if (!row) throw new Error("invalid device token");
    const device = await store.getDevice(row.deviceId);
    if (row.revoked || device?.revoked) throw new Error("device revoked");
    if (now() >= row.expiresAt) throw new Error("device token expired");
    return { deviceId: row.deviceId, userId: row.userId, workspaceId: row.workspaceId };
  }

  async function revokeDevice(deviceId: string): Promise<void> {
    const device = await store.getDevice(deviceId);
    if (device) {
      device.revoked = true;
      await store.saveDevice(device);
    }
    for (const token of await store.listTokensByDevice(deviceId)) {
      token.revoked = true;
      await store.saveToken(token);
    }
  }

  return { startPairing, approvePairing, exchangeToken, verifyToken, revokeDevice };
}
