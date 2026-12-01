import { timingSafeEqual } from "node:crypto";
import { checkCompetitorUrl } from "@/lib/data/competitor-url-pilot";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const maxDuration = 25;

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (appVariant() !== "prod" || process.env.VERCEL_ENV !== "production" || !secret)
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
  const result = await Promise.allSettled(
    targets.map(({ id, workspace_id }) =>
      checkCompetitorUrl(workspace_id, id, `daily:${day}:${id}`, true),
    ),
  );
  const outcomes = result.map((entry) =>
    entry.status === "fulfilled" ? (entry.value?.status ?? "skipped") : "unavailable",
  );
  return Response.json(
    { selected: targets.length, outcomes },
    { status: outcomes.includes("unavailable") ? 503 : 200 },
  );
}
