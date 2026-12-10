import { timingSafeEqual } from "node:crypto";

import { runCentralIngest } from "@/lib/central-ingest/runner";
import type { LaneFilter } from "@/lib/central-ingest/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID_LANES: readonly string[] = ["fast", "media", "global", "all"];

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
 * Phase 1.1 central zero-auth ingestion (every 4h via apps/web/vercel.json).
 * `?lane=fast|media|global|all` (default `all`) selects the registry lane;
 * each source is fetched conditionally and isolated from its siblings.
 */
export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  const laneParam = new URL(request.url).searchParams.get("lane") ?? "all";
  if (!VALID_LANES.includes(laneParam)) {
    return Response.json(
      { error: "invalid_lane" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await runCentralIngest({ lane: laneParam as LaneFilter });
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "central_ingest_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
