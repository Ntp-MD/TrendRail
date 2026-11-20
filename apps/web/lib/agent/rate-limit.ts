import "server-only";

export type RateWindow = { count: number; resetAt: number };
export type RateLimitOptions = { limit: number; windowMs: number };
export type RateLimitResult = { allowed: boolean; retryAfter: number };

/** Store is injected so production can use a durable adapter and tests use a Map. */
export function checkRateLimit(
  store: Map<string, RateWindow>,
  key: string,
  now: number,
  options: RateLimitOptions,
): RateLimitResult {
  const current = store.get(key);
  if (!current || now >= current.resetAt) {
    const resetAt = now + options.windowMs;
    store.set(key, { count: 1, resetAt });
    return { allowed: true, retryAfter: 0 };
  }
  if (current.count >= options.limit) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}
