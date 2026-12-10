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

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    new URL(request.url).origin !== origin ||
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
      const { checkThaiMarketPilot } = await import("@/lib/analysis/thai-market-pilot");
      return checkThaiMarketPilot();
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
