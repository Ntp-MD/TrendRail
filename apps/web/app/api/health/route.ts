import { countItems } from "@/lib/data/items";
import { deriveQueueHealth, getWorkerProgress } from "@/lib/data/jobs";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

const WORKER_STALE_MS = 5 * 60 * 1000;

export const dynamic = "force-dynamic";

/** Read-only smoke check: liveness in live; Supabase and worker status in prod/mockup. */
export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    // Live holds no service credentials; keep the monitor green with liveness only.
    if (appVariant() === "live") {
      return Response.json(
        { ok: true },
        {
          headers: {
            "x-request-id": requestId,
            "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
          },
        },
      );
    }
    const [active, archived, trash] = await Promise.all([
      countItems("active"),
      countItems("archived"),
      countItems("trash"),
    ]);

    let worker: { lastSeen: string | null; stale: boolean } | null = null;
    let workers: Awaited<ReturnType<typeof deriveQueueHealth>>["workers"] = [];
    let progress: Awaited<ReturnType<typeof getWorkerProgress>> = {
      lastJobId: null,
      lastJobKind: null,
      lastJobAt: null,
      lastJobStatus: null,
    };
    const [{ data, error }, jobProgress] = await Promise.all([
      supabaseAdmin().from("worker_status").select("id,last_seen,note"),
      // Progress needs a workspace context; health must still answer when it is absent.
      getWorkerProgress().catch(() => progress),
    ]);
    if (error) throw new Error(`worker_status: ${error.message}`);
    const rows = (data ?? []) as Array<{
      id: number;
      last_seen: string | null;
      note?: string | null;
    }>;
    const health = deriveQueueHealth(rows, jobProgress, Date.now());
    worker = {
      lastSeen: health.lastSeen,
      stale: !health.lastSeen || Date.now() - Date.parse(health.lastSeen) > WORKER_STALE_MS,
    };
    workers = health.workers;
    progress = health.progress;

    return Response.json(
      { ok: true, items: { active, archived, trash }, worker, workers, progress },
      {
        headers: {
          "x-request-id": requestId,
          // The scheduled health check and dashboards can share a short cache.
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error(
      JSON.stringify({
        level: "error",
        event: "health_failed",
        request_id: requestId,
        error: message,
      }),
    );
    return Response.json(
      { ok: false, error: "health check failed" },
      { status: 500, headers: { "x-request-id": requestId } },
    );
  }
}
