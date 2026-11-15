/** Lightweight structured server log for usage counters; no cookies, IPs, or content bodies. */
export function logEvent(event: string, data: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      level: "info",
      event,
      at: new Date().toISOString(),
      ...data,
    }),
  );
}
