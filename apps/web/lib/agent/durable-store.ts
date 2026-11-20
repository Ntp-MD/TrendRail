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
    key,
    now,
    limit: options.limit,
    window_ms: options.windowMs,
  });
  if (error) throw new Error("durable rate limit unavailable");
  return {
    allowed: Boolean(data?.allowed),
    retryAfter: Number(data?.retry_after) || 0,
  };
}
