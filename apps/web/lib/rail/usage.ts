import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

export type RailUsageOperation = "retrieval" | "web" | "model" | "verifier";

export type RailUsageEvent = {
  workspaceId?: string;
  accountId?: string;
  operation: RailUsageOperation;
  units: number;
  latencyMs: number;
  cacheHit?: boolean;
};

type UsageClient = {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
  };
};

export async function recordRailUsageWithClient(
  client: UsageClient,
  event: RailUsageEvent,
): Promise<void> {
  if (
    !["retrieval", "web", "model", "verifier"].includes(event.operation) ||
    !Number.isFinite(event.units) ||
    event.units < 0 ||
    !Number.isInteger(event.latencyMs) ||
    event.latencyMs < 0
  ) {
    throw new Error("invalid rail usage event");
  }
  const { error } = await client.from("rail_usage_events").insert({
    workspace_id: event.workspaceId ?? null,
    account_id: event.accountId ?? null,
    operation: event.operation,
    units: event.units,
    latency_ms: event.latencyMs,
    cache_hit: event.cacheHit ?? false,
  });
  if (error) throw new Error("rail usage write failed");
}

export async function recordRailUsage(event: RailUsageEvent): Promise<void> {
  try {
    await recordRailUsageWithClient(supabaseAdmin(), event);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "rail_usage_write_failed",
        operation: event.operation,
        workspaceId: event.workspaceId ?? null,
        accountId: event.accountId ?? null,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
