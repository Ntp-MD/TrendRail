/** Invisible transport anti-abuse limits for Rail. No quota accounting, no storage. */

export const RAIL_RATE_LIMITS = {
  guest: { limit: 15, windowMs: 60_000 },
  member: { limit: 30, windowMs: 60_000 },
} as const;

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSec: number };

/** Sliding-window counter; one instance per process is enough for burst protection. */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(options: { limit: number; windowMs: number; now?: () => number }) {
    this.limit = options.limit;
    this.windowMs = options.windowMs;
    this.now = options.now ?? (() => Date.now());
  }

  take(key: string): RateDecision {
    const now = this.now();
    const cutoff = now - this.windowMs;
    const stamps = (this.hits.get(key) ?? []).filter((stamp) => stamp > cutoff);
    if (stamps.length >= this.limit) {
      const oldest = stamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, stamps);
      return { allowed: false, retryAfterSec };
    }
    stamps.push(now);
    this.hits.set(key, stamps);
    if (this.hits.size > 5_000) this.prune(cutoff);
    return { allowed: true };
  }

  private prune(cutoff: number): void {
    for (const [key, stamps] of this.hits) {
      if (!stamps.some((stamp) => stamp > cutoff)) this.hits.delete(key);
    }
  }
}

/** One in-flight turn per session; a second concurrent submit gets a polite busy response. */
export class InFlightGuard {
  private readonly active = new Set<string>();

  acquire(key: string): boolean {
    if (this.active.has(key)) return false;
    this.active.add(key);
    return true;
  }

  release(key: string): void {
    this.active.delete(key);
  }
}

/** Best-effort client identity for burst limits; never used for authorization. */
export function clientIpKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = headers.get("x-real-ip")?.trim();
  return forwarded || real || "unknown";
}
