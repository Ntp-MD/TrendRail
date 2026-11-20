import "server-only";

import { machineError, machineJson } from "./http";
import { checkRateLimit } from "./rate-limit";

export type PairingAuth = {
  startPairing: (label: string) => Promise<Record<string, unknown>>;
  exchangePairing: (pollingSecret: string) => Promise<Record<string, unknown>>;
  exchangeCredential: (deviceId: string, credential: string) => Promise<Record<string, unknown>>;
};

export type RateCheck = (
  store: unknown,
  key: string,
  now: number,
  options: { limit: number; windowMs: number },
) => Promise<{ allowed: boolean; retryAfter: number }> | { allowed: boolean; retryAfter: number };

export type PairingHandlerDeps = {
  auth: PairingAuth;
  rateStore: unknown;
  now: () => number;
  rateOptions?: { limit: number; windowMs: number };
  rateCheck?: RateCheck;
};

type MachineRequest = {
  headers: { get: (name: string) => string | null };
  json: () => Promise<unknown>;
};

/** Shared rate-limited wrapper for the three unauthenticated machine entry points. */
function limited(deps: PairingHandlerDeps, defaultLimit: number) {
  const options = deps.rateOptions ?? { limit: defaultLimit, windowMs: 60_000 };
  return async function check(request: MachineRequest): Promise<Response | null> {
    const clientKey = request.headers.get("x-forwarded-for")?.trim() || "unknown";
    const rate = await (deps.rateCheck ?? checkRateLimit)(
      deps.rateStore as Map<string, { count: number; resetAt: number }>,
      clientKey,
      deps.now(),
      options,
    );
    return rate.allowed ? null : machineError(429, "rate_limited", rate.retryAfter);
  };
}

/**
 * Pairing start. All state is injected, so no browser cookies, Supabase client, or
 * request-specific secrets enter this module.
 */
export function createPairingStartHandler(deps: PairingHandlerDeps) {
  const check = limited(deps, 5);
  return async function handlePairingStart(request: MachineRequest) {
    const blocked = await check(request);
    if (blocked) return blocked;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const label = typeof body.label === "string" ? body.label.slice(0, 120) : "";
    try {
      return machineJson(200, await deps.auth.startPairing(label));
    } catch {
      return machineError(422, "invalid_pairing_request");
    }
  };
}

/** Polling-secret exchange: returns the durable device credential, not an access token. */
export function createPairingExchangeHandler(deps: PairingHandlerDeps) {
  const check = limited(deps, 10);
  return async function handlePairingExchange(request: MachineRequest) {
    const blocked = await check(request);
    if (blocked) return blocked;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const pollingSecret = typeof body.pollingSecret === "string" ? body.pollingSecret : "";
    if (!pollingSecret) return machineError(422, "invalid_pairing_request");
    try {
      return machineJson(200, await deps.auth.exchangePairing(pollingSecret));
    } catch {
      return machineError(401, "invalid_polling_secret");
    }
  };
}

/** Credential exchange: a paired device trades its stored credential for a short token. */
export function createCredentialExchangeHandler(deps: PairingHandlerDeps) {
  const check = limited(deps, 20);
  return async function handleCredentialExchange(request: MachineRequest) {
    const blocked = await check(request);
    if (blocked) return blocked;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
    const credential = typeof body.credential === "string" ? body.credential : "";
    if (!deviceId || !credential) return machineError(422, "invalid_pairing_request");
    try {
      return machineJson(200, await deps.auth.exchangeCredential(deviceId, credential));
    } catch {
      return machineError(401, "invalid_credential");
    }
  };
}
