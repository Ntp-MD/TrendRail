import "server-only";

export type RateLimitClient = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: { allowed: boolean; retry_after: number } | null; error: unknown }>;
};

export type RateLimitOptions = { limit: number; windowMs: number };
export type RateLimitResult = { allowed: boolean; retryAfter: number };

/**
 * Durable, atomic rate limiting for machine endpoints. The counter lives in Postgres,
 * so a lost serverless invocation cannot reset it (no process-memory fallbacks).
 */
export async function checkDurableRateLimit(
  client: RateLimitClient,
  key: string,
  now: number,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const { data, error } = await client.rpc("agent_rate_limit", {
    p_key: key,
    p_now: new Date(now).toISOString(),
    p_limit: options.limit,
    p_window_ms: options.windowMs,
  });
  if (error) throw new Error("durable rate limit unavailable");
  // Functions declared `returns table (...)` come back from PostgREST as a one-row array.
  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed?: boolean; retry_after?: number }
    | null
    | undefined;
  return {
    allowed: Boolean(row?.allowed),
    retryAfter: Number(row?.retry_after) || 0,
  };
}
