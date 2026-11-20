import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

import { checkDurableRateLimit, type RateLimitClient } from "./durable-store";
import { machineError } from "./http";
import { createSupabaseJobStore } from "./job-store";
import { createMachineHandlers } from "./machine";
import { createSupabaseAgentStore, type SupabaseLike } from "./supabase-store";

export type MachineRouteKind = "heartbeat" | "claim" | "renew" | "complete";

const RATE = { limit: 30, windowMs: 60_000 };

/** Shared wiring for the four device job-lifecycle endpoints. */
export function createMachineRoute(kind: MachineRouteKind) {
  return async function handleMachineRequest(request: Request): Promise<Response> {
    if (appVariant() !== "prod" || process.env.DEVICE_AGENT_ENABLED !== "1") {
      return machineError(403, "agent_disabled") as Response;
    }
    // Completion needs a durable transactional store; until then, fail closed.
    if (kind === "complete") {
      return machineError(503, "completion_store_not_ready") as Response;
    }
    const client = supabaseAdmin() as unknown as SupabaseLike & RateLimitClient;
    const ip = request.headers.get("x-forwarded-for")?.trim() || "unknown";
    const rate = await checkDurableRateLimit(client, `${kind}:${ip}`, Date.now(), RATE);
    if (!rate.allowed) {
      return machineError(429, "rate_limited", rate.retryAfter) as Response;
    }
    const handlers = createMachineHandlers({
      authStore: createSupabaseAgentStore(client),
      jobs: [],
      jobStore: createSupabaseJobStore(client as never),
      now: () => Date.now(),
    });
    return handlers[kind](request) as unknown as Response;
  };
}
