import { timingSafeEqual } from "node:crypto";
import { assertNoSecretsInPayload, isBusinessProfile } from "@/lib/ai/contracts";
import {
  ACTIVE_CRON_WINDOW_DAYS,
  type BriefNewsHighlight,
  extractPublicPersonaContext,
  isBriefSnapshot,
  isScanReceipt,
  MAX_CRON_WINDOW_DAYS,
  MIN_CRON_WINDOW_DAYS,
} from "@/lib/lead/contracts";
import { readDailyObservations } from "@/lib/lead/daily-delta";
import { type CollectedPublicSignal, synthesizeBriefSnapshot } from "@/lib/lead/monitor";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const maxDuration = 25;

function activeWindowDays(): number {
  const raw = Number(process.env.DAILY_MONITOR_ACTIVE_DAYS);
  if (Number.isInteger(raw) && raw >= MIN_CRON_WINDOW_DAYS && raw <= MAX_CRON_WINDOW_DAYS) {
    return raw;
  }
  return ACTIVE_CRON_WINDOW_DAYS;
}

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

export async function GET(request: Request): Promise<Response> {
  const denied = authorizeCron(request);
  if (denied) return denied;

  const days = activeWindowDays();
  const db = supabaseAdmin();
  const claimed = await db.rpc("claim_daily_monitor_batch", {
    p_stage: "brief",
    p_limit: 4,
    p_active_days: days,
  });
  if (claimed.error) {
    return Response.json({ error: "batch_unavailable" }, { status: 503 });
  }

  const rows = (Array.isArray(claimed.data) ? claimed.data : []) as Array<{
    run_day: string;
    workspace_id: string;
  }>;

  const outcomes = await Promise.all(
    rows.map(async ({ run_day, workspace_id }) => {
      try {
        const [
          { data: profileRow, error: profileError },
          { data: comps, error: competitorError },
          { data: snapRow, error: snapshotError },
        ] = await Promise.all([
          db
            .from("ai_outputs")
            .select("payload")
            .eq("workspace_id", workspace_id)
            .eq("kind", "profile")
            .eq("scope_key", "default")
            .maybeSingle(),
          db
            .from("competitors")
            .select("name")
            .eq("workspace_id", workspace_id)
            .eq("confirmed", true),
          db
            .from("workspace_brief_snapshots")
            .select("news_highlights,meta")
            .eq("workspace_id", workspace_id)
            .eq("brief_date", run_day)
            .maybeSingle(),
        ]);

        if (profileError || competitorError || snapshotError)
          throw new Error("Could not load collection or business profile");
        const profilePayload = (profileRow as { payload?: unknown } | null)?.payload;
        const profile = isBusinessProfile(profilePayload) ? profilePayload : null;
        const compNames = ((comps ?? []) as Array<{ name?: string }>)
          .map((c) => c.name ?? "")
          .filter(Boolean);
        const publicPersona = extractPublicPersonaContext(profile, compNames);

        if (!publicPersona) {
          const { error: statusError } = await db
            .from("daily_monitor_runs")
            .update({ status: "done", detail: "no public persona" })
            .eq("run_day", run_day)
            .eq("stage", "brief")
            .eq("workspace_id", workspace_id);
          if (statusError) throw new Error("Could not save monitor status");
          return "done:empty";
        }

        const rawHighlights = Array.isArray(
          (snapRow as { news_highlights?: unknown } | null)?.news_highlights,
        )
          ? (snapRow as { news_highlights: BriefNewsHighlight[] }).news_highlights
          : [];

        if (!snapRow) throw new Error("Missing collection snapshot");
        const dailyObservations = readDailyObservations(snapRow.meta);
        const signals: CollectedPublicSignal[] =
          dailyObservations?.filter((item) => item.deltaTag !== "ALREADY_COVERED") ??
          rawHighlights.map((h) => ({
            title: h.title,
            summary: h.summary,
            url: h.url,
            sourceLabel: h.sourceLabel,
            category: h.category,
            publishedAt: h.publishedAt,
          }));

        const receipt = snapRow?.meta?.scanReceipt;
        const { snapshot, suggestedTodos, usedLlm, quotaSkipped } = await synthesizeBriefSnapshot({
          scanReceipt: isScanReceipt(receipt) ? receipt : undefined,
          publicPersona,
          signals,
          origin: "cron",
          briefDate: run_day,
          useLlm: true,
          workspaceId: workspace_id,
          quotaBucket: "cron",
        });

        if (quotaSkipped) {
          const { error: statusError } = await db
            .from("daily_monitor_runs")
            .update({ status: "skipped_quota", detail: "cron monthly quota exhausted" })
            .eq("run_day", run_day)
            .eq("stage", "brief")
            .eq("workspace_id", workspace_id);
          if (statusError) throw new Error("Could not save monitor status");
          return "skipped_quota";
        }

        const tasks = suggestedTodos.slice(0, 2);
        if (!isBriefSnapshot(snapshot) || !assertNoSecretsInPayload({ snapshot, tasks }).ok) {
          throw new Error("Invalid daily brief");
        }
        const { error } = await db.rpc("finish_daily_monitor_brief", {
          p_workspace: workspace_id,
          p_day: run_day,
          p_snapshot: snapshot,
          p_meta: { stage: "brief", usedLlm, generatedAt: snapshot.generatedAt },
          p_todos: tasks,
          p_count: signals.length,
          p_detail: usedLlm ? "llm_brief" : "fallback_brief",
        });
        if (error) throw new Error("Could not save the daily brief and its tasks");

        return usedLlm ? "done:llm" : "done:fallback";
      } catch (err) {
        const { error: statusError } = await db
          .from("daily_monitor_runs")
          .update({
            status: "failed",
            detail: err instanceof Error ? err.message.slice(0, 480) : "brief failed",
          })
          .eq("run_day", run_day)
          .eq("stage", "brief")
          .eq("workspace_id", workspace_id);
        if (statusError) return "failed:status";
        return "failed";
      }
    }),
  );

  return Response.json(
    { stage: "brief", claimed: rows.length, outcomes },
    {
      status: outcomes.some((outcome) => outcome.startsWith("failed")) ? 503 : 200,
    },
  );
}
