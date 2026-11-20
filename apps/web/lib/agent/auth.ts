import "server-only";

import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import spec from "../../../../backend/device_agent/protocol.json";
import type { SourceState } from "./source-state";

export type PairingRow = {
  codeHash: string;
  secretHash: string;
  label: string;
  expiresAt: number;
  approved: boolean;
  consumed: boolean;
  exchanged: boolean;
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
  paused: boolean;
  credentialHash?: string;
  credentialExpiresAt?: number;
  lastSeenAt?: number;
  appVersion?: string;
  capabilities?: Record<string, unknown>;
  createdAt?: number;
};

export type TokenRow = {
  tokenHash: string;
  deviceId: string;
  expiresAt: number;
  revoked: boolean;
};

export type PairingScope = { userId: string; workspaceId: string; deviceId: string };
export type PairingBinding = PairingScope & { label: string };
export type AgentScope = { deviceId: string; userId: string; workspaceId: string };
export type SourceRow = {
  source: string;
  state: SourceState;
  reasonCode: string;
  verifiedAt: number | null;
  updatedAt?: number;
};

/**
 * Durable server-side storage for device identity and presence. Every mutation that must be
 * conditional (approve/consume a pairing, issue credentials/tokens, heartbeat, source state)
 * is an atomic store operation so the route handlers stay free of read-modify-write races.
 */
export type AgentStore = {
  getPairingByCodeHash(hash: string): Promise<PairingRow | null>;
  getPairingBySecretHash(hash: string): Promise<PairingRow | null>;
  savePairing(row: PairingRow): Promise<void>;
  approvePairing(codeHash: string, scope: PairingScope, now: number): Promise<boolean>;
  consumePairing(secretHash: string, now: number): Promise<PairingBinding | null>;
  getDevice(id: string): Promise<DeviceRow | null>;
  issueCredential(
    deviceId: string,
    credentialHash: string,
    expiresAt: number,
    now: number,
  ): Promise<boolean>;
  issueToken(
    deviceId: string,
    tokenHash: string,
    expiresAt: number,
    now: number,
    maxLive: number,
  ): Promise<boolean>;
  getTokenByHash(hash: string): Promise<TokenRow | null>;
  revokeDevice(deviceId: string, now: number): Promise<void>;
  heartbeat(
    deviceId: string,
    now: number,
    appVersion: string,
    capabilities: Record<string, unknown>,
  ): Promise<{ paused: boolean; revoked: boolean } | null>;
  setSourceState(
    deviceId: string,
    source: string,
    state: SourceState,
    reasonCode: string,
    now: number,
  ): Promise<boolean>;
  listSources(deviceId: string): Promise<SourceRow[]>;
  setPaused(deviceId: string, paused: boolean, now: number): Promise<boolean>;
  listDevices(workspaceId: string): Promise<DeviceRow[]>;
};

const hash = (value: string): string => createHash("sha256").update(value).digest("hex");

const sameHash = (left: string, right: string): boolean => {
  if (left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
};

/** Async adapter over Maps, used by fixtures and by the in-process fallback. */
export function createMemoryAgentStore(maps: {
  pairings: Map<string, PairingRow>;
  devices: Map<string, DeviceRow>;
  tokens: Map<string, TokenRow>;
  sources?: Map<string, SourceRow[]>;
}): AgentStore {
  const sources = maps.sources ?? new Map<string, SourceRow[]>();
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
    async approvePairing(codeHash, scope, now) {
      const row = maps.pairings.get(codeHash);
      if (!row || row.approved || row.consumed || now >= row.expiresAt) return false;
      row.approved = true;
      row.consumed = true;
      row.userId = scope.userId;
      row.workspaceId = scope.workspaceId;
      row.deviceId = scope.deviceId;
      maps.devices.set(scope.deviceId, {
        id: scope.deviceId,
        userId: scope.userId,
        workspaceId: scope.workspaceId,
        label: row.label,
        revoked: false,
        paused: false,
        createdAt: now,
      });
      return true;
    },
    async consumePairing(secretHash, now) {
      const row = [...maps.pairings.values()].find((entry) => entry.secretHash === secretHash);
      if (
        !row?.approved ||
        !row.consumed ||
        row.exchanged ||
        now >= row.expiresAt ||
        !row.userId ||
        !row.workspaceId ||
        !row.deviceId
      ) {
        return null;
      }
      row.exchanged = true;
      return {
        deviceId: row.deviceId,
        userId: row.userId,
        workspaceId: row.workspaceId,
        label: row.label,
      };
    },
    async getDevice(id) {
      return maps.devices.get(id) ?? null;
    },
    async issueCredential(deviceId, credentialHash, expiresAt, now) {
      const device = maps.devices.get(deviceId);
      if (!device || device.revoked) return false;
      device.credentialHash = credentialHash;
      device.credentialExpiresAt = expiresAt;
      device.lastSeenAt = now;
      return true;
    },
    async issueToken(deviceId, tokenHash, expiresAt, now, maxLive) {
      const device = maps.devices.get(deviceId);
      if (!device || device.revoked) return false;
      for (const [key, row] of maps.tokens) {
        if (row.deviceId === deviceId && (row.revoked || now >= row.expiresAt))
          maps.tokens.delete(key);
      }
      const live = [...maps.tokens.values()]
        .filter((row) => row.deviceId === deviceId)
        .sort((left, right) => (left.expiresAt ?? 0) - (right.expiresAt ?? 0));
      const excess = live.length - Math.max(maxLive, 1) + 1;
      for (const row of live.slice(0, Math.max(excess, 0))) row.revoked = true;
      maps.tokens.set(tokenHash, { tokenHash, deviceId, expiresAt, revoked: false });
      return true;
    },
    async getTokenByHash(value) {
      return maps.tokens.get(value) ?? null;
    },
    async revokeDevice(deviceId, now) {
      const device = maps.devices.get(deviceId);
      if (device) {
        device.revoked = true;
        device.credentialHash = undefined;
        device.credentialExpiresAt = undefined;
        device.lastSeenAt = now;
      }
      for (const token of maps.tokens.values()) {
        if (token.deviceId === deviceId) token.revoked = true;
      }
    },
    async heartbeat(deviceId, now, appVersion, capabilities) {
      const device = maps.devices.get(deviceId);
      if (!device) return null;
      device.lastSeenAt = now;
      if (appVersion) device.appVersion = appVersion;
      if (capabilities) device.capabilities = capabilities;
      return { paused: device.paused, revoked: device.revoked };
    },
    async setSourceState(deviceId, source, state, reasonCode, now) {
      const device = maps.devices.get(deviceId);
      if (!device || device.revoked) return false;
      const rows = sources.get(deviceId) ?? [];
      const row = rows.find((entry) => entry.source === source);
      const next: SourceRow = {
        source,
        state,
        reasonCode: reasonCode.slice(0, spec.limits.max_source_reason_chars),
        verifiedAt: now,
        updatedAt: now,
      };
      if (row) Object.assign(row, next);
      else rows.push(next);
      sources.set(deviceId, rows);
      return true;
    },
    async listSources(deviceId) {
      return sources.get(deviceId) ?? [];
    },
    async setPaused(deviceId, paused) {
      const device = maps.devices.get(deviceId);
      if (!device || device.revoked) return false;
      device.paused = paused;
      return true;
    },
    async listDevices(workspaceId) {
      return [...maps.devices.values()].filter((row) => row.workspaceId === workspaceId);
    },
  };
}

/**
 * Pairing and credential lifecycle. Identity comes from the stored rows, never from a request
 * body, and each mutation is delegated to the atomic store primitive.
 */
export function createAgentAuth(store: AgentStore, now: () => number = Date.now) {
  const pairingTtl = spec.limits.pairing_expiry_seconds * 1000;
  const tokenTtl = spec.limits.access_token_ttl_seconds * 1000;
  const credentialTtl = spec.limits.device_credential_ttl_days * 86_400_000;

  async function startPairing(label: string) {
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const pollingSecret = randomBytes(24).toString("base64url");
    const expiresAt = now() + pairingTtl;
    await store.savePairing({
      codeHash: hash(code),
      secretHash: hash(pollingSecret),
      label: label.slice(0, spec.limits.max_label_chars),
      expiresAt,
      approved: false,
      consumed: false,
      exchanged: false,
    });
    return {
      code,
      pollingSecret,
      expiresAt: new Date(expiresAt).toISOString(),
      expiresInSeconds: spec.limits.pairing_expiry_seconds,
      verificationPath: "/join/device",
    };
  }

  async function approvePairing(code: string, scope: PairingScope): Promise<AgentScope> {
    const row = await store.getPairingByCodeHash(hash(code));
    if (row && now() >= row.expiresAt) throw new Error("pairing code expired");
    const approved = await store.approvePairing(hash(code), scope, now());
    if (!approved) throw new Error("pairing code is invalid, expired, or already consumed");
    return scope;
  }

  async function exchangePairing(pollingSecret: string) {
    const binding = await store.consumePairing(hash(pollingSecret), now());
    if (!binding) throw new Error("pairing cannot be exchanged");
    const credential = randomBytes(32).toString("base64url");
    const expiresAt = now() + credentialTtl;
    const issued = await store.issueCredential(
      binding.deviceId,
      hash(credential),
      expiresAt,
      now(),
    );
    if (!issued) throw new Error("device revoked");
    return {
      deviceId: binding.deviceId,
      credential,
      credentialExpiresAt: new Date(expiresAt).toISOString(),
      expiresInSeconds: credentialTtl / 1000,
      protocolVersion: spec.protocol_version,
    };
  }

  async function exchangeCredential(deviceId: string, credential: string) {
    if (!deviceId.trim() || !credential.trim()) throw new Error("invalid credential");
    const device = await store.getDevice(deviceId);
    if (!device) throw new Error("invalid credential");
    if (device.revoked) throw new Error("device revoked");
    if (
      !device.credentialHash ||
      !device.credentialExpiresAt ||
      now() >= device.credentialExpiresAt
    ) {
      throw new Error("invalid credential");
    }
    if (!sameHash(device.credentialHash, hash(credential))) throw new Error("invalid credential");
    const token = randomBytes(32).toString("base64url");
    const expiresAt = now() + tokenTtl;
    const issued = await store.issueToken(
      device.id,
      hash(token),
      expiresAt,
      now(),
      spec.limits.max_live_tokens_per_device,
    );
    if (!issued) throw new Error("device revoked");
    return {
      deviceId: device.id,
      token,
      expiresAt: new Date(expiresAt).toISOString(),
      expiresInSeconds: spec.limits.access_token_ttl_seconds,
    };
  }

  async function verifyToken(token: string): Promise<AgentScope> {
    const row = await store.getTokenByHash(hash(token));
    if (!row) throw new Error("invalid device token");
    if (row.revoked) throw new Error("device token revoked");
    if (now() >= row.expiresAt) throw new Error("device token expired");
    const device = await store.getDevice(row.deviceId);
    if (!device) throw new Error("device token revoked");
    if (device.revoked) throw new Error("device revoked");
    return { deviceId: device.id, userId: device.userId, workspaceId: device.workspaceId };
  }

  async function revokeDevice(deviceId: string): Promise<void> {
    await store.revokeDevice(deviceId, now());
  }

  return {
    startPairing,
    approvePairing,
    exchangePairing,
    exchangeCredential,
    verifyToken,
    revokeDevice,
  };
}
