import "server-only";

import { assertNoSecretsInPayload } from "@/lib/ai/contracts";
import type { JarvisBrainState } from "@/lib/rail/jarvis-brain-core";
import {
  addMemoryToBrain,
  containsBrainSecret,
  createDefaultJarvisBrain,
  normalizeJarvisBrainState,
} from "@/lib/rail/jarvis-brain-core";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Mirrors the Jarvis Brain ai_outputs contract in lib/rail/jarvis-brain.ts. */
const JARVIS_BRAIN_KIND = "profile" as const;
const JARVIS_BRAIN_SCOPE_KEY = "raily:jarvis-brain" as const;

export type LegacyRailMemoryRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  kind: "summary" | "preference";
  content: string;
  confirmed: boolean;
  expiresAt: Date | string;
  updatedAt: Date | string;
};

export type LegacyRailMemorySkipped = {
  secret: number;
  unconfirmed: number;
  expired: number;
  duplicate: number;
};

export type MergeLegacyRailMemoryResult = {
  brain: JarvisBrainState;
  migratedIds: string[];
  skipped: LegacyRailMemorySkipped;
};

/**
 * Minimal structural view of the Supabase query builder used here, so tests
 * can inject a fake client without standing up a real Supabase client.
 */
export type RailMemoryMigrationQuery = {
  select: (...args: unknown[]) => RailMemoryMigrationQuery;
  eq: (...args: unknown[]) => RailMemoryMigrationQuery;
  gt: (...args: unknown[]) => RailMemoryMigrationQuery;
  order: (...args: unknown[]) => RailMemoryMigrationQuery;
  limit: (...args: unknown[]) => RailMemoryMigrationQuery;
  maybeSingle?: () => Promise<{ data: unknown; error: unknown }>;
  upsert: (...args: unknown[]) => Promise<{ error: unknown }>;
};

export type RailMemoryMigrationClient = {
  from: (table: string) => RailMemoryMigrationQuery;
};

export type RailMemoryMigrationClientFactory =
  | (() => RailMemoryMigrationClient | Promise<RailMemoryMigrationClient>)
  | RailMemoryMigrationClient
  | {
      clientFactory?: RailMemoryMigrationClientFactory;
      client?: RailMemoryMigrationClient;
      supabaseAdmin?: () => RailMemoryMigrationClient | Promise<RailMemoryMigrationClient>;
      now?: Date | string;
    };

export type RailMemoryMigrationResult = {
  scanned: number;
  migrated: number;
  skipped: LegacyRailMemorySkipped;
};

function toTime(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") return Date.parse(value);
  if (typeof value === "number") return value;
  return Number.NaN;
}

function toIso(value: unknown): string | null {
  const time = toTime(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/**
 * Purely merge confirmed, unexpired legacy rail_memory rows into a Brain.
 * Survivors are folded oldest-first through addMemoryToBrain, so the newest
 * survivor ends up first and the Brain's 40-memory cap keeps the newest 40.
 * Duplicates are still folded (refreshing them deterministically in place);
 * they are only reported via `skipped.duplicate`.
 */
export function mergeLegacyRailMemoryRows(
  brain: JarvisBrainState,
  rows: readonly LegacyRailMemoryRow[],
  now: Date | string,
): MergeLegacyRailMemoryResult {
  const nowTime = Number.isFinite(toTime(now)) ? toTime(now) : Date.now();
  const nowIso = new Date(nowTime).toISOString();
  const skipped: LegacyRailMemorySkipped = {
    secret: 0,
    unconfirmed: 0,
    expired: 0,
    duplicate: 0,
  };

  const initialBrain = brain ?? createDefaultJarvisBrain();
  const initialIds = new Set(initialBrain.memories.map((memory) => memory.id));
  const seenText = new Set(
    initialBrain.memories
      .map((memory) => (typeof memory.text === "string" ? memory.text.trim().toLowerCase() : ""))
      .filter(Boolean),
  );

  const survivors: LegacyRailMemoryRow[] = [];
  for (const row of rows ?? []) {
    if (!row || row.confirmed !== true) {
      skipped.unconfirmed += 1;
      continue;
    }
    const expiresAt = toTime(row.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= nowTime) {
      skipped.expired += 1;
      continue;
    }
    const content = typeof row.content === "string" ? row.content : "";
    if (!content.trim() || containsBrainSecret(content)) {
      skipped.secret += 1;
      continue;
    }
    survivors.push(row);
  }

  survivors.sort((left, right) => {
    const leftTime = toTime(left.updatedAt);
    const rightTime = toTime(right.updatedAt);
    return (Number.isFinite(leftTime) ? leftTime : 0) - (Number.isFinite(rightTime) ? rightTime : 0);
  });

  let result = initialBrain;
  for (const row of survivors) {
    const key = row.content.trim().toLowerCase();
    if (seenText.has(key)) {
      skipped.duplicate += 1;
    } else {
      seenText.add(key);
    }
    result = addMemoryToBrain(result, {
      kind: row.kind === "preference" ? "preference" : "fact",
      text: row.content,
      id: `legacy-${row.id}`,
      createdAt: toIso(row.updatedAt) ?? nowIso,
    });
  }

  const resultIds = new Set(result.memories.map((memory) => memory.id));
  const migratedIds = survivors
    .filter((row) => {
      const memoryId = `legacy-${row.id}`;
      return resultIds.has(memoryId) && !initialIds.has(memoryId);
    })
    .map((row) => String(row.id));

  return { brain: result, migratedIds, skipped };
}

function mapRailMemoryRow(raw: Record<string, unknown>, workspaceId: string): LegacyRailMemoryRow {
  return {
    id: String(raw.id ?? ""),
    workspaceId: String(raw.workspaceId ?? raw.workspace_id ?? workspaceId),
    accountId: String(raw.accountId ?? raw.account_id ?? ""),
    kind: raw.kind === "preference" ? "preference" : "summary",
    content: typeof raw.content === "string" ? raw.content : String(raw.content ?? ""),
    confirmed: raw.confirmed === true,
    expiresAt: (raw.expires_at ?? raw.expiresAt ?? "") as Date | string,
    updatedAt: (raw.updated_at ?? raw.updatedAt ?? "") as Date | string,
  };
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return String(error ?? "unknown error");
}

function throwIfError(error: unknown, context: string): void {
  if (error) throw new Error(`${context}: ${errorMessage(error)}`);
}

async function resolveClient(
  clientFactory: RailMemoryMigrationClientFactory | undefined,
): Promise<RailMemoryMigrationClient> {
  if (!clientFactory) return supabaseAdmin() as unknown as RailMemoryMigrationClient;
  if (typeof clientFactory === "function") {
    return (await (clientFactory as () => unknown)()) as RailMemoryMigrationClient;
  }
  if (typeof clientFactory === "object") {
    if (typeof (clientFactory as RailMemoryMigrationClient).from === "function") {
      return clientFactory as RailMemoryMigrationClient;
    }
    const options = clientFactory as {
      clientFactory?: RailMemoryMigrationClientFactory;
      client?: RailMemoryMigrationClient;
      supabaseAdmin?: () => RailMemoryMigrationClient | Promise<RailMemoryMigrationClient>;
    };
    if (options.client && typeof options.client.from === "function") return options.client;
    if (options.clientFactory) return resolveClient(options.clientFactory);
    if (typeof options.supabaseAdmin === "function") return options.supabaseAdmin();
  }
  return supabaseAdmin() as unknown as RailMemoryMigrationClient;
}

function resolveNow(
  clientFactory: RailMemoryMigrationClientFactory | undefined,
  now: Date | string | undefined,
): Date {
  if (now !== undefined) {
    const time = toTime(now);
    return new Date(Number.isFinite(time) ? time : Date.now());
  }
  if (clientFactory && typeof clientFactory === "object" && "now" in clientFactory) {
    const optionNow = (clientFactory as { now?: Date | string }).now;
    if (optionNow !== undefined) {
      const time = toTime(optionNow);
      return new Date(Number.isFinite(time) ? time : Date.now());
    }
  }
  return new Date();
}

/**
 * Ops-invoked one-shot migration for a single workspace. Reads confirmed,
 * unexpired rail_memory rows, merges them into the workspace Brain payload,
 * and writes the payload back only when the merged brain differs.
 */
export async function migrateRailMemoryForWorkspace(
  workspaceId: string,
  clientFactory?: RailMemoryMigrationClientFactory,
  now?: Date | string,
): Promise<RailMemoryMigrationResult> {
  const client = await resolveClient(clientFactory);
  const nowDate = resolveNow(clientFactory, now);
  const nowIso = nowDate.toISOString();

  let railQuery = client
    .from("rail_memory")
    .select("id,workspace_id,account_id,kind,content,confirmed,expires_at,updated_at")
    .eq("workspace_id", workspaceId)
    .eq("confirmed", true)
    .gt("expires_at", nowIso);
  const railQueryAny = railQuery as unknown as Record<string, unknown>;
  if (typeof railQueryAny.order === "function") {
    railQuery = (railQueryAny.order as (...args: unknown[]) => RailMemoryMigrationQuery).call(
      railQuery,
      "updated_at",
      { ascending: true },
    );
  }
  const railQueryAfterOrder = railQuery as unknown as Record<string, unknown>;
  if (typeof railQueryAfterOrder.limit === "function") {
    railQuery = (railQueryAfterOrder.limit as (...args: unknown[]) => RailMemoryMigrationQuery).call(
      railQuery,
      500,
    );
  }
  const railResult = await (railQuery as unknown as PromiseLike<{
    data: unknown;
    error: unknown;
  }>);
  throwIfError(railResult.error, "rail memory migration: rail_memory read failed");
  const rawRows = Array.isArray(railResult.data) ? railResult.data : [];
  const rows = rawRows.map((row) =>
    mapRailMemoryRow(row as Record<string, unknown>, workspaceId),
  );

  const brainQuery = client
    .from("ai_outputs")
    .select("payload")
    .eq("workspace_id", workspaceId)
    .eq("kind", JARVIS_BRAIN_KIND)
    .eq("scope_key", JARVIS_BRAIN_SCOPE_KEY);
  const brainResult =
    typeof (brainQuery as RailMemoryMigrationQuery).maybeSingle === "function"
      ? await (brainQuery as RailMemoryMigrationQuery).maybeSingle!()
      : await (brainQuery as unknown as PromiseLike<{ data: unknown; error: unknown }>);
  throwIfError(brainResult.error, "rail memory migration: ai_outputs read failed");

  const payload = Array.isArray(brainResult.data)
    ? (brainResult.data[0] as { payload?: unknown } | undefined)?.payload
    : (brainResult.data as { payload?: unknown } | null)?.payload;
  const initialBrain = normalizeJarvisBrainState(payload) ?? createDefaultJarvisBrain();

  const merged = mergeLegacyRailMemoryRows(initialBrain, rows, nowDate);

  if (JSON.stringify(merged.brain) !== JSON.stringify(initialBrain)) {
    const normalized = normalizeJarvisBrainState(merged.brain);
    if (!normalized) throw new Error("rail memory migration: jarvis brain invalid after merge");
    if (!assertNoSecretsInPayload(normalized).ok) {
      throw new Error("rail memory migration: jarvis brain rejected: secret payload");
    }
    if (JSON.stringify(normalized) !== JSON.stringify(initialBrain)) {
      const writeResult = await client.from("ai_outputs").upsert(
        {
          workspace_id: workspaceId,
          kind: JARVIS_BRAIN_KIND,
          scope_key: JARVIS_BRAIN_SCOPE_KEY,
          payload: normalized,
        },
        { onConflict: "workspace_id,kind,scope_key" },
      );
      throwIfError(writeResult?.error, "rail memory migration: ai_outputs write failed");
    }
  }

  return { scanned: rawRows.length, migrated: merged.migratedIds.length, skipped: merged.skipped };
}
