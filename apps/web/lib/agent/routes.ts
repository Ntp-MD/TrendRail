import "server-only";

import { machineError, machineJson } from "./http";
import { checkRateLimit } from "./rate-limit";

export type PairingAuth = {
  startPairing: (label: string) => Promise<Record<string, unknown>>;
  exchangeToken: (pollingSecret: string) => Promise<Record<string, unknown>>;
};

export type PairingHandlerDeps = {
  auth: PairingAuth;
  rateStore: Map<string, { count: number; resetAt: number }>;
  now: () => number;
  rateOptions?: { limit: number; windowMs: number };
};

/**
 * Pure machine handler for pairing start and token exchange. All state is injected, so
 * no browser cookies, Supabase client, or request-specific secrets enter this module.
 */
export function createPairingHandler(deps: PairingHandlerDeps) {
  const options = deps.rateOptions ?? { limit: 5, windowMs: 60_000 };
  return async function handlePairing(request: {
    headers: { get: (name: string) => string | null };
    json: () => Promise<unknown>;
  }) {
    const now = deps.now();
    const clientKey = request.headers.get("x-forwarded-for")?.trim() || "unknown";
    const rate = checkRateLimit(deps.rateStore, clientKey, now, options);
    if (!rate.allowed) return machineError(429, "rate_limited", rate.retryAfter);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const pollingSecret = typeof body.pollingSecret === "string" ? body.pollingSecret : "";
    if (pollingSecret) {
      try {
        return machineJson(200, await deps.auth.exchangeToken(pollingSecret));
      } catch {
        return machineError(401, "invalid_polling_secret");
      }
    }
    const label = typeof body.label === "string" ? body.label.slice(0, 120) : "";
    try {
      return machineJson(200, await deps.auth.startPairing(label));
    } catch {
      return machineError(422, "invalid_pairing_request");
    }
  };
}
