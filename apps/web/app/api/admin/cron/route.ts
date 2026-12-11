import { type AdminCronJob, isAdminCronJob } from "@/lib/admin/cron-jobs";
import { getStrictOwnerSession, strictOwnerGateResponse } from "@/lib/auth/admin-session";
import { runCentralIngest } from "@/lib/central-ingest/runner";
import { runAuthorityIngest } from "@/lib/central-rag/authority-ingest";
import { runPainPointIngest } from "@/lib/central-rag/pain-points";
import { runCentralConsensusPipeline } from "@/lib/central-rag/pipeline";
import { runWeeklyDigest } from "@/lib/central-rag/weekly-digest";
import { runCrowdTrendIndex } from "@/lib/phase4/crowd-index";
import { morningBriefUnsubscribeSecret, runMorningBriefCron } from "@/lib/phase4/morning-brief";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

/**
 * Invoke one central cron runner directly (server-side lib call). The
 * `CRON_SECRET` that guards the scheduled `/api/cron/*` routes is never
 * needed or exposed here: the strict owner session is the authorization.
 */
async function runAdminCron(job: AdminCronJob): Promise<unknown> {
  switch (job) {
    case "central-ingest":
      return runCentralIngest({ lane: "all" });
    case "central-consensus":
      return runCentralConsensusPipeline();
    case "authority-ingest":
      return runAuthorityIngest();
    case "pain-points":
      return runPainPointIngest();
    case "weekly-digest":
      return runWeeklyDigest();
    case "morning-brief":
      return runMorningBriefCron({ secret: morningBriefUnsubscribeSecret() });
    case "crowd-index":
      return runCrowdTrendIndex();
  }
}

/**
 * `POST /api/admin/cron` — strict-owner only manual cron trigger.
 * Body: `{ job }` with one of `ADMIN_CRON_JOBS`.
 * Returns `{ ok, job, durationMs, result }`.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = strictOwnerGateResponse(await getStrictOwnerSession());
  if (denied) return denied;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: "invalid_request" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const job =
    payload && typeof payload === "object" ? (payload as Record<string, unknown>).job : undefined;
  if (!isAdminCronJob(job)) {
    return Response.json(
      { ok: false, error: "invalid_job" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const startedAt = Date.now();
  try {
    const result = await runAdminCron(job);
    return Response.json(
      { ok: true, job, durationMs: Date.now() - startedAt, result },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        job,
        durationMs: Date.now() - startedAt,
        error: "cron_failed",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
