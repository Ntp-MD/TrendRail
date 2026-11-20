import { createAgentAuth } from "@/lib/agent/auth";
import { checkDurableRateLimit, type RateLimitClient } from "@/lib/agent/durable-store";
import { machineError } from "@/lib/agent/http";
import { createPairingExchangeHandler } from "@/lib/agent/routes";
import { createSupabaseAgentStore, type SupabaseLike } from "@/lib/agent/supabase-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RATE = { limit: 10, windowMs: 60_000 };

/** Exchange an approved pairing's polling secret for the durable device credential. */
export async function POST(request: Request) {
  if (appVariant() !== "prod" || process.env.DEVICE_AGENT_ENABLED !== "1") {
    return machineError(403, "agent_disabled") as Response;
  }
  const client = supabaseAdmin() as unknown as SupabaseLike & RateLimitClient;
  const handler = createPairingExchangeHandler({
    auth: createAgentAuth(createSupabaseAgentStore(client)),
    rateStore: null,
    rateCheck: (_store, key, now) => checkDurableRateLimit(client, key, now, RATE),
    rateOptions: RATE,
    now: () => Date.now(),
  });
  return handler(request) as unknown as Response;
}
