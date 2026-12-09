import { timingSafeEqual } from "node:crypto";
import { getOrCreateWeeklyForecast } from "@/lib/forecast/weekly-forecast";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const maxDuration = 25;

function authorizeCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret || appVariant() !== "prod") {
    return Response.json({ error: "disabled" }, { status: 404 });
  }
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

/**
 * Weekly cache warm-up (Monday 05:00 Bangkok via apps/web/vercel.json): generate
 * this week's forecast ahead of the first visit for up to 4 recently active,
 * non-deleted workspaces, reusing the shared forecast service so cron and the
 * forecast card store exactly one row per workspace and week.
 */
export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  const now = new Date();
  const cutoff = new Date(now.getTime() - 14 * 86_400_000).toISOString();

  let workspaceIds: string[];
  try {
    const db = supabaseAdmin();
    const { data: workspaces, error: wsError } = await db
      .from("workspaces")
      .select("id,last_active_at")
      .is("deleted_at", null)
      .gte("last_active_at", cutoff)
      .order("last_active_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(4);
    if (wsError) {
      return Response.json({ error: "workspaces_unavailable" }, { status: 503 });
    }
    workspaceIds = ((workspaces ?? []) as Array<{ id: string }>).map((w) => w.id);
  } catch {
    return Response.json({ error: "workspaces_unavailable" }, { status: 503 });
  }

  const outcomes = await Promise.all(
    workspaceIds.map(async (workspaceId) => {
      try {
        const result = await getOrCreateWeeklyForecast(workspaceId, now);
        return result.status === "ready";
      } catch {
        return false;
      }
    }),
  );

  const ready = outcomes.filter(Boolean).length;
  const unavailable = outcomes.length - ready;

  return Response.json(
    { ok: unavailable === 0, workspaces: workspaceIds.length, ready, unavailable },
    { status: unavailable === 0 ? 200 : 503 },
  );
}
