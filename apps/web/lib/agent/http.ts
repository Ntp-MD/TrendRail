import "server-only";

/** Machine routes always answer bounded JSON with no-store, never an HTML login redirect. */
export function machineJson(status: number, body: unknown): Response {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  // The Response constructor rejects a body on 204/205/304; `no work` is a status only.
  if (status === 204 || status === 205 || status === 304) {
    return new Response(null, { status, headers });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function machineError(status: number, code: string, retryAfter?: number): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  if (retryAfter !== undefined) headers.set("Retry-After", String(retryAfter));
  return new Response(JSON.stringify({ error: code }), { status, headers });
}
