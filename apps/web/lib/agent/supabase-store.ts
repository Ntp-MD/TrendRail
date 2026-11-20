import "server-only";

import type { AgentStore, DeviceRow, PairingRow, TokenRow } from "./auth";

type Row = Record<string, unknown>;

export type SupabaseLike = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: unknown,
      ) => {
        maybeSingle: () => PromiseLike<{ data: Row | null; error: unknown }>;
        then: (
          resolve: (value: { data: Row[]; error: unknown }) => void,
          reject: (error: unknown) => void,
        ) => Promise<void>;
      };
    };
    upsert: (row: Row, options?: { onConflict?: string }) => Promise<{ error: unknown }>;
  };
};

const TABLES = {
  pairings: "agent_pairings",
  devices: "agent_devices",
  tokens: "agent_access_tokens",
} as const;

/** Durable agent store. The client is injected; this module never creates a Supabase client. */
export function createSupabaseAgentStore(db: SupabaseLike): AgentStore {
  const one = async (table: string, column: string, value: unknown): Promise<Row | null> => {
    const { data, error } = await db.from(table).select("payload").eq(column, value).maybeSingle();
    if (error) throw new Error("agent store read failed");
    return (data?.payload as Row | undefined) ?? null;
  };
  const many = async (table: string, column: string, value: unknown): Promise<Row[]> => {
    const { data, error } = await db.from(table).select("payload").eq(column, value);
    if (error) throw new Error("agent store list failed");
    return ((data ?? []) as Row[]).map((row) => row.payload as Row);
  };

  return {
    getPairingByCodeHash: async (value) =>
      (await one(TABLES.pairings, "code_hash", value)) as PairingRow | null,
    getPairingBySecretHash: async (value) =>
      (await one(TABLES.pairings, "polling_secret_hash", value)) as PairingRow | null,
    async savePairing(row) {
      await db.from(TABLES.pairings).upsert(
        {
          code_hash: row.codeHash,
          polling_secret_hash: row.secretHash,
          payload: row,
        },
        { onConflict: "code_hash" },
      );
    },
    getDevice: async (id) => (await one(TABLES.devices, "id", id)) as DeviceRow | null,
    async saveDevice(row) {
      await db.from(TABLES.devices).upsert({ id: row.id, payload: row }, { onConflict: "id" });
    },
    listTokensByDevice: async (deviceId) =>
      (await many(TABLES.tokens, "device_id", deviceId)) as TokenRow[],
    getTokenByHash: async (value) =>
      (await one(TABLES.tokens, "token_hash", value)) as TokenRow | null,
    async saveToken(row) {
      await db
        .from(TABLES.tokens)
        .upsert(
          { device_id: row.deviceId, token_hash: row.tokenHash, payload: row },
          { onConflict: "token_hash" },
        );
    },
  };
}
