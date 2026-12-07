import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

import { createDurableComplete } from "./completion-store";
import { checkDurableRateLimit, type RateLimitClient } from "./durable-store";
import { machineError } from "./http";
import { createSupabaseJobStore } from "./job-store";
import { createMachineHandlers } from "./machine";
import { createSupabaseAgentStore, type SupabaseLike } from "./supabase-store";

export type MachineRouteKind =
  | "heartbeat"
  | "claim"
  | "renew"
  | "cancelAck"
  | "complete"
  | "sourceReady";

const RATE = { limit: 30, windowMs: 60_000 };

type MachineRequest = {
  headers: { get: (name: string) => string | null };
};

type JsonObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** One rate-limit identity per request; forwarded chains must never become the key. */
function clientIp(request: MachineRequest): string {
  const vercel = request.headers.get("x-vercel-forwarded-for");
  const first = vercel?.split(",")[0]?.trim();
  if (first) return first;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const chain = request.headers.get("x-forwarded-for");
  if (chain) {
    const hops = chain
      .split(",")
      .map((hop) => hop.trim())
      .filter(Boolean);
    const rightmost = hops[hops.length - 1];
    if (rightmost) return rightmost;
  }
  return "unknown";
}

/** Parse once, reject non-object JSON, and hand handlers the already-validated body. */
async function validateJsonRequest(
  request: Request,
): Promise<{ request: Request } | { error: Response }> {
  if (typeof request.json !== "function") return { request };

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: machineError(400, "invalid_json") as Response };
  }
  if (!isPlainObject(body)) {
    return { error: machineError(422, "invalid_request_body") as Response };
  }

  const validated = new Proxy(request, {
    get(target, property) {
      if (property === "json") return async () => body;
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { request: validated };
}

/** Shared wiring for the device lifecycle endpoints. */
export function createMachineRoute(kind: MachineRouteKind) {
  return async function handleMachineRequest(request: Request): Promise<Response> {
    if (appVariant() !== "prod" || process.env.DEVICE_AGENT_ENABLED !== "1") {
      return machineError(403, "agent_disabled") as Response;
    }
    const client = supabaseAdmin() as unknown as SupabaseLike & RateLimitClient;
    let rate: Awaited<ReturnType<typeof checkDurableRateLimit>>;
    try {
      rate = await checkDurableRateLimit(client, `${kind}:${clientIp(request)}`, Date.now(), RATE);
    } catch {
      return machineError(503, "rate_limit_unavailable") as Response;
    }
    if (!rate.allowed) {
      return machineError(429, "rate_limited", rate.retryAfter) as Response;
    }
    const validated = await validateJsonRequest(request);
    if ("error" in validated) return validated.error;
    const handlers = createMachineHandlers({
      authStore: createSupabaseAgentStore(client),
      jobStore: createSupabaseJobStore(client as never),
      complete: createDurableComplete(client as never),
      now: () => Date.now(),
    });
    return handlers[kind](validated.request) as unknown as Response;
  };
}
