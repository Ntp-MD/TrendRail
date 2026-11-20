import "server-only";

import type {
  AgentStore,
  DeviceRow,
  PairingBinding,
  PairingRow,
  PairingScope,
  SourceRow,
  TokenRow,
} from "./auth";
import { isSourceState, type SourceState } from "./source-state";

type Row = Record<string, unknown>;
type SingleResult = PromiseLike<{ data: Row | null; error: unknown }>;
type ListResult = PromiseLike<{ data: Row[] | null; error: unknown }>;
type WriteResult = PromiseLike<{ error: unknown }>;

export type Query = ListResult & {
  eq(column: string, value: unknown): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(count: number): Query;
  maybeSingle(): SingleResult;
};

export type Table = {
  select(columns: string): Query;
  insert(row: Row | Row[]): WriteResult;
  update(row: Row): WriteResult & { eq(column: string, value: unknown): WriteResult };
  upsert(row: Row, options?: { onConflict?: string }): WriteResult;
};

export type SupabaseLike = {
  from(table: string): Table;
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};

const TABLES = {
  pairings: "agent_pairings",
  devices: "agent_devices",
  tokens: "agent_access_tokens",
  sources: "agent_source_connections",
} as const;

function toMs(value: unknown): number | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function fromMs(value: number | undefined | null): string | null {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value).toISOString() : null;
}

function pairingFrom(row: Row): PairingRow {
  return {
    codeHash: String(row.code_hash ?? ""),
    secretHash: String(row.polling_secret_hash ?? ""),
    label: String(row.device_label ?? ""),
    expiresAt: toMs(row.expires_at) ?? 0,
    approved: Boolean(row.approved_at),
    consumed: Boolean(row.consumed_at),
    exchanged: Boolean(row.exchanged_at),
    userId: row.user_id ? String(row.user_id) : undefined,
    workspaceId: row.workspace_id ? String(row.workspace_id) : undefined,
    deviceId: row.device_id ? String(row.device_id) : undefined,
  };
}

function deviceFrom(row: Row): DeviceRow {
  return {
    id: String(row.id ?? ""),
    userId: String(row.user_id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    label: String(row.label ?? ""),
    revoked: Boolean(row.revoked_at),
    paused: Boolean(row.paused),
    credentialHash: row.credential_hash ? String(row.credential_hash) : undefined,
    credentialExpiresAt: toMs(row.credential_expires_at),
    lastSeenAt: toMs(row.last_seen_at),
    appVersion: row.app_version ? String(row.app_version) : undefined,
    capabilities:
      row.capabilities && typeof row.capabilities === "object"
        ? (row.capabilities as Record<string, unknown>)
        : undefined,
    createdAt: toMs(row.created_at),
  };
}

function sourceFrom(row: Row): SourceRow {
  const state = String(row.state ?? "unknown");
  return {
    source: String(row.source ?? ""),
    state: isSourceState(state) ? state : "unknown",
    reasonCode: String(row.reason_code ?? ""),
    verifiedAt: toMs(row.verified_at) ?? null,
    updatedAt: toMs(row.updated_at),
  };
}

const PAIRING_COLUMNS =
  "code_hash,polling_secret_hash,device_label,expires_at,approved_at,consumed_at,exchanged_at,user_id,workspace_id,device_id";
const DEVICE_COLUMNS =
  "id,user_id,workspace_id,label,revoked_at,paused,credential_hash,credential_expires_at,last_seen_at,app_version,capabilities,created_at";

async function single(query: { maybeSingle(): SingleResult }, reason: string): Promise<Row | null> {
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(reason);
  return data;
}

async function many(query: ListResult, reason: string): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw new Error(reason);
  return data ?? [];
}

function rpcRow(data: unknown): Row | null {
  return data && typeof data === "object" ? (data as Row) : null;
}

/** Durable agent store. The client is injected; this module never creates a Supabase client. */
export function createSupabaseAgentStore(db: SupabaseLike, now: () => number = Date.now) {
  const store: AgentStore = {
    async getPairingByCodeHash(value) {
      const row = await single(
        db.from(TABLES.pairings).select(PAIRING_COLUMNS).eq("code_hash", value),
        "agent store read failed",
      );
      return row ? pairingFrom(row) : null;
    },
    async getPairingBySecretHash(value) {
      const row = await single(
        db.from(TABLES.pairings).select(PAIRING_COLUMNS).eq("polling_secret_hash", value),
        "agent store read failed",
      );
      return row ? pairingFrom(row) : null;
    },
    async savePairing(row) {
      const { error } = await db.from(TABLES.pairings).upsert(
        {
          code_hash: row.codeHash,
          polling_secret_hash: row.secretHash,
          device_label: row.label,
          expires_at: fromMs(row.expiresAt),
          approved_at: row.approved ? fromMs(now()) : null,
          consumed_at: row.consumed ? fromMs(now()) : null,
          exchanged_at: row.exchanged ? fromMs(now()) : null,
          user_id: row.userId ?? null,
          workspace_id: row.workspaceId ?? null,
          device_id: row.deviceId ?? null,
        },
        { onConflict: "code_hash" },
      );
      if (error) throw new Error("agent store write failed");
    },
    async approvePairing(codeHash, scope: PairingScope) {
      const { data, error } = await db.rpc("agent_approve_pairing", {
        p_code_hash: codeHash,
        p_user: scope.userId,
        p_workspace: scope.workspaceId,
        p_device: scope.deviceId,
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
      return rpcRow(data) !== null;
    },
    async consumePairing(secretHash) {
      const { data, error } = await db.rpc("agent_consume_pairing", {
        p_secret_hash: secretHash,
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
      const row = rpcRow(data);
      if (!row) return null;
      const binding: PairingBinding = {
        deviceId: String(row.deviceId ?? ""),
        userId: String(row.userId ?? ""),
        workspaceId: String(row.workspaceId ?? ""),
        label: String(row.label ?? ""),
      };
      if (!binding.deviceId || !binding.userId || !binding.workspaceId) return null;
      return binding;
    },
    async getDevice(id) {
      const row = await single(
        db.from(TABLES.devices).select(DEVICE_COLUMNS).eq("id", id),
        "agent store read failed",
      );
      return row ? deviceFrom(row) : null;
    },
    async issueCredential(deviceId, credentialHash, expiresAt) {
      const { data, error } = await db.rpc("agent_issue_credential", {
        p_device: deviceId,
        p_credential_hash: credentialHash,
        p_expires: fromMs(expiresAt),
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
      return data === true;
    },
    async issueToken(deviceId, tokenHash, expiresAt, _now, maxLive) {
      const { data, error } = await db.rpc("agent_issue_token", {
        p_device: deviceId,
        p_token_hash: tokenHash,
        p_expires: fromMs(expiresAt),
        p_now: fromMs(now()),
        p_max_live: maxLive,
      });
      if (error) throw new Error("agent store write failed");
      return data === true;
    },
    async getTokenByHash(value) {
      const row = await single(
        db.from(TABLES.tokens).select("device_id,expires_at,revoked_at").eq("token_hash", value),
        "agent store read failed",
      );
      if (!row) return null;
      const token: TokenRow = {
        tokenHash: value,
        deviceId: String(row.device_id ?? ""),
        expiresAt: toMs(row.expires_at) ?? 0,
        revoked: Boolean(row.revoked_at),
      };
      return token;
    },
    async revokeDevice(deviceId) {
      const { error } = await db.rpc("agent_revoke_device", {
        p_device: deviceId,
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
    },
    async heartbeat(deviceId, _now, appVersion, capabilities) {
      const { data, error } = await db.rpc("agent_heartbeat", {
        p_device: deviceId,
        p_now: fromMs(now()),
        p_app_version: appVersion,
        p_capabilities: capabilities,
      });
      if (error) throw new Error("agent store write failed");
      const row = rpcRow(data);
      if (!row) return null;
      return { paused: Boolean(row.paused), revoked: Boolean(row.revoked) };
    },
    async setSourceState(deviceId, source, state, reasonCode) {
      const { data, error } = await db.rpc("agent_set_source_state", {
        p_device: deviceId,
        p_source: source,
        p_state: state,
        p_reason: reasonCode,
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
      return data === true;
    },
    async listSources(deviceId) {
      const rows = await many(
        db
          .from(TABLES.sources)
          .select("source,state,reason_code,verified_at,updated_at")
          .eq("device_id", deviceId),
        "agent store read failed",
      );
      return rows.map(sourceFrom);
    },
    async setPaused(deviceId, paused) {
      const { data, error } = await db.rpc("agent_set_device_paused", {
        p_device: deviceId,
        p_paused: paused,
        p_now: fromMs(now()),
      });
      if (error) throw new Error("agent store write failed");
      return data === true;
    },
    async listDevices(workspaceId) {
      const rows = await many(
        db.from(TABLES.devices).select(DEVICE_COLUMNS).eq("workspace_id", workspaceId),
        "agent store read failed",
      );
      return rows.map(deviceFrom);
    },
  };
  return store;
}

/** Convert a validated device source state into the store vocabulary. */
export function sourceState(value: string): SourceState | null {
  return isSourceState(value) ? value : null;
}
