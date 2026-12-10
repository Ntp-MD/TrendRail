import { normalizePilotUrl } from "@/lib/analysis/competitor-url-source";
import {
  checkCompetitorUrl,
  readCompetitorUrlResult,
  saveCompetitorUrlTarget,
  setCompetitorUrlDailyCheck,
} from "@/lib/data/competitor-url-pilot";
import { assertWritable, dailyCompetitorChecksAvailable } from "@/lib/variant";
import {
  activeWorkspaceId,
  requireActorId,
  requireWorkspacePermission,
} from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const maxDuration = 20;

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const invalid = () => Response.json({ error: "invalid_request" }, { status: 400 });
const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });

// Development-only fallback for when Next builds the server request URL with
// localhost but the browser arrived via 127.0.0.1 (or another loopback name).
// Uses only the actual Host header — never X-Forwarded-Host — and requires a
// same-origin fetch, loopback on both sides, and matching protocol/port.
function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

function isDevelopmentLoopbackOrigin(request: Request, origin: string | null): boolean {
  if (process.env.NODE_ENV !== "development" || !origin) return false;
  if (request.headers.get("sec-fetch-site") !== "same-origin") return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    const requestUrl = new URL(request.url);
    const hostUrl = new URL(`${requestUrl.protocol}//${host}`);
    return (
      isLoopbackHostname(requestUrl.hostname) &&
      isLoopbackHostname(hostUrl.hostname) &&
      hostUrl.protocol === requestUrl.protocol &&
      hostUrl.port === requestUrl.port &&
      hostUrl.host === host &&
      origin === `${requestUrl.protocol}//${host}`
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const strictOrigin = Boolean(origin) && new URL(request.url).origin === origin;
  if (
    (!strictOrigin && !isDevelopmentLoopbackOrigin(request, origin)) ||
    !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")
  )
    return forbidden();

  let workspaceId: string | null;
  let actorId: string;
  try {
    assertWritable();
    workspaceId = await activeWorkspaceId();
    if (!workspaceId) return forbidden();
    actorId = await requireActorId();
    await requireWorkspacePermission("collect.run");
  } catch {
    return forbidden();
  }

  const input = await request.json().catch(() => null);
  if (!input || input.workspaceId !== workspaceId) return forbidden();
  let run: () => Promise<unknown>;
  if (input.kind === "save") {
    if (
      typeof input.competitorId !== "string" ||
      !uuid.test(input.competitorId) ||
      typeof input.url !== "string" ||
      typeof input.offerLabel !== "string" ||
      !input.offerLabel.trim() ||
      input.offerLabel.trim().normalize("NFKC").length > 120
    )
      return invalid();
    try {
      normalizePilotUrl(input.url);
    } catch {
      return invalid();
    }
    run = () => saveCompetitorUrlTarget(workspaceId, actorId, input);
  } else if (input.kind === "schedule") {
    if (
      typeof input.targetId !== "string" ||
      !uuid.test(input.targetId) ||
      typeof input.enabled !== "boolean"
    )
      return invalid();
    if (input.enabled && !dailyCompetitorChecksAvailable())
      return Response.json({ error: "schedule_unavailable" }, { status: 503 });
    run = () => setCompetitorUrlDailyCheck(workspaceId, input.targetId, input.enabled);
  } else if (input.kind === "check") {
    if (
      typeof input.targetId !== "string" ||
      !uuid.test(input.targetId) ||
      typeof input.idempotencyKey !== "string" ||
      input.idempotencyKey.startsWith("daily:") ||
      !/^[\w:-]{16,128}$/.test(input.idempotencyKey)
    )
      return invalid();
    run = () => checkCompetitorUrl(workspaceId, input.targetId, input.idempotencyKey);
  } else if (input.kind === "result") {
    if (
      typeof input.targetId !== "string" ||
      !uuid.test(input.targetId) ||
      typeof input.runId !== "string" ||
      !uuid.test(input.runId)
    )
      return invalid();
    run = () => readCompetitorUrlResult(workspaceId, input.targetId, input.runId);
  } else if (input.kind === "thai_market_pilot") {
    // Development-only: same gates above plus NODE_ENV. Caller URL/config
    // is ignored; the pilot reads only its four fixed official pages and
    // makes no DB calls. Loaded lazily so other kinds never pull it in.
    if (process.env.NODE_ENV !== "development") return forbidden();
    run = async () => {
      const [{ checkThaiMarketPilot }, cache] = await Promise.all([
        import("@/lib/analysis/thai-market-pilot"),
        import("@/lib/analysis/thai-market-pilot-cache"),
      ]);
      const result = await checkThaiMarketPilot();
      // Store before responding so other tabs/sessions can read this check.
      // A run with no verified source keeps the last usable snapshot.
      if (result.sources.some((source) => source.status === "verified")) {
        await cache.saveThaiMarketPilotCache(workspaceId, result);
      }
      return result;
    };
  } else if (input.kind === "thai_market_pilot_latest") {
    // Development-only like the pilot itself. Reads only the local cache:
    // no external fetch, and a missing/bad cache returns { result: null }.
    if (process.env.NODE_ENV !== "development") return forbidden();
    run = async () => {
      const cache = await import("@/lib/analysis/thai-market-pilot-cache");
      return { result: await cache.readThaiMarketPilotCache(workspaceId) };
    };
  } else {
    return invalid();
  }
  try {
    const result = await run();
    return result ? Response.json(result) : Response.json({ error: "not_found" }, { status: 404 });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
