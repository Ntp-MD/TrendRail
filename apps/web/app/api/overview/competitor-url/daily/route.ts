import { timingSafeEqual } from "node:crypto";
import { checkCompetitorUrl } from "@/lib/data/competitor-url-pilot";
import { supabaseAdmin } from "@/lib/supabase/server";
import { dailyCompetitorChecksAvailable } from "@/lib/variant";

export const runtime = "nodejs";
export const maxDuration = 25;

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || !dailyCompetitorChecksAvailable())
    return Response.json({ error: "disabled" }, { status: 404 });

  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return Response.json({ error: "unauthorized" }, { status: 401 });

  const batch = await supabaseAdmin().rpc("prepare_competitor_url_daily_batch").single();
  if (batch.error) return Response.json({ error: "batch_unavailable" }, { status: 503 });

  const { check_day: day, selected_targets: targets } = batch.data as {
    check_day: string;
    selected_targets: { id: string; workspace_id: string }[];
  };
  const retry = new URL(request.url).pathname.endsWith("/retry");
  const result = await Promise.allSettled(
    targets.map(async ({ id, workspace_id }) => {
      const key = `daily:${day}:${id}`;
      const primary = await checkCompetitorUrl(workspace_id, id, key, true);
      if (retry && primary?.interrupted) {
        return checkCompetitorUrl(workspace_id, id, `${key}:retry`, true);
      }
      return primary;
    }),
  );
  const outcomes = result.map((entry) =>
    entry.status === "fulfilled"
      ? entry.value?.interrupted
        ? "interrupted"
        : (entry.value?.status ?? "skipped")
      : "unavailable",
  );
  return Response.json(
    { selected: targets.length, outcomes },
    {
      status: outcomes.some((outcome) =>
        ["unavailable", "running", "interrupted"].includes(outcome),
      )
        ? 503
        : 200,
    },
  );
}
