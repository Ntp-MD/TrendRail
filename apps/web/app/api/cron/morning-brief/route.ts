import { timingSafeEqual } from "node:crypto";

import { morningBriefUnsubscribeSecret, runMorningBriefCron } from "@/lib/phase4/morning-brief";
import {
  createMorningBriefDeliverer,
  getMorningBriefTransportStatus,
} from "@/lib/phase4/morning-brief-delivery";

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
 * Phase 4.1 Proactive Morning Brief (daily via apps/web/vercel.json):
 * builds one brief per enabled workspace from its persona, recent signals,
 * and competitor updates, with signed one-click unsubscribe links.
 */
export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  try {
    const transport = getMorningBriefTransportStatus();
    const deliverer =
      transport.emailConfigured || transport.lineConfigured ? createMorningBriefDeliverer() : null;
    const result = await runMorningBriefCron({
      secret: morningBriefUnsubscribeSecret(),
      deliver: deliverer
        ? async (brief, setting) => {
            const outcome = await deliverer(brief, setting);
            if (!outcome.delivered) throw new Error(outcome.reason ?? "unconfigured");
          }
        : undefined,
    });
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "morning_brief_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
