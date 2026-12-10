import { timingSafeEqual } from "node:crypto";

import { runCentralConsensusPipeline } from "@/lib/central-rag/pipeline";

export const runtime = "nodejs";
export const maxDuration = 60;

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function requestHostname(request: Request): string {
  try {
    return new URL(request.url).hostname.toLowerCase();
  } catch {
    const host = (request.headers.get("host") ?? "").split(":")[0].trim().toLowerCase();
    return host;
  }
}

/**
 * When `CRON_SECRET` is set, require `Bearer <CRON_SECRET>` (timing-safe).
 * Without a secret, only a local development request may run: NODE_ENV is
 * `development`, VERCEL_ENV is not `production`, and the host is localhost.
 * Everything else is hidden behind 404.
 */
function authorizeCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return Response.json(
        { error: "unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    return null;
  }
  const allowed =
    process.env.NODE_ENV === "development" &&
    process.env.VERCEL_ENV !== "production" &&
    isLocalHost(requestHostname(request));
  if (!allowed) {
    return Response.json(
      { error: "disabled" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}

/**
 * Phase 1.2 central consensus pass (every 4h via apps/web/vercel.json):
 * clusters recent `raw_signals`, collapses PR copies to a single vote,
 * upserts corroborated/high-consensus chunks, stamps processed signals,
 * and prunes expired chunks.
 */
export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  try {
    const result = await runCentralConsensusPipeline();
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "central_consensus_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
