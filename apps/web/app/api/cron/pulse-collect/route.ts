import { timingSafeEqual } from "node:crypto";
import { mergeItems } from "@/lib/collect/merge";
import { collectGnews, collectGoogleTrends, collectWikipedia } from "@/lib/collect/sources";
import { ACTIVE_CRON_WINDOW_DAYS, isWorkspaceActiveForCron } from "@/lib/lead/contracts";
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
 * Lightweight zero-LLM daily midday cron (06:00 UTC / 13:00 BKK via apps/web/vercel.json)
 * to refresh free public trend feeds (Google Trends TH, Wikipedia TH, and up to 2 active
 * keywords on Google News) for recently active workspaces without touching AI quota.
 */
export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  const ownerId = process.env.SUPABASE_USER_ID;
  if (!ownerId) {
    return Response.json({ error: "owner_missing" }, { status: 503 });
  }

  const db = supabaseAdmin();
  const { data: workspaces, error: wsError } = await db
    .from("workspaces")
    .select("id,last_active_at")
    .is("archived_at", null)
    .order("last_active_at", { ascending: false, nullsFirst: false })
    .limit(4);
  if (wsError) {
    return Response.json({ error: "workspaces_unavailable" }, { status: 503 });
  }

  const now = new Date();
  const workspaceIds = ((workspaces ?? []) as Array<{ id: string; last_active_at?: string | null }>)
    .filter((w) => isWorkspaceActiveForCron(w.last_active_at, now, ACTIVE_CRON_WINDOW_DAYS))
    .map((w) => w.id);

  if (workspaceIds.length === 0) {
    return Response.json(
      { ok: true, workspaces: 0, added: 0, errorCount: 0 },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const [trendsRes, wikiRes] = await Promise.all([
    collectGoogleTrends("*"),
    collectWikipedia("*"),
  ]);

  let totalAdded = 0;
  let errorCount = trendsRes.errors.length + wikiRes.errors.length;

  for (const workspaceId of workspaceIds) {
    const publicItems = [...trendsRes.items.slice(0, 10), ...wikiRes.items.slice(0, 10)];
    if (publicItems.length > 0) {
      const merged = await mergeItems(publicItems, "*", workspaceId, ownerId);
      totalAdded += merged.added;
      errorCount += merged.errors.length;
    }

    const { data: profiles } = await db
      .from("profiles")
      .select("keywords")
      .eq("workspace_id", workspaceId)
      .limit(3);
    const keywords = [
      ...new Set(
        ((profiles ?? []) as Array<{ keywords?: string[] }>)
          .flatMap((p) => p.keywords ?? [])
          .map((k) => k.trim())
          .filter(Boolean),
      ),
    ].slice(0, 2);

    for (const kw of keywords) {
      const gnews = await collectGnews(kw, 3);
      errorCount += gnews.errors.length;
      if (gnews.items.length > 0) {
        const merged = await mergeItems(gnews.items, kw, workspaceId, ownerId);
        totalAdded += merged.added;
        errorCount += merged.errors.length;
      }
    }
  }

  return Response.json(
    {
      ok: true,
      workspaces: workspaceIds.length,
      added: totalAdded,
      errorCount,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
