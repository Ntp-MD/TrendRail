import { timingSafeEqual } from "node:crypto";
import { isBusinessProfile } from "@/lib/ai/contracts";
import {
  ACTIVE_CRON_WINDOW_DAYS,
  extractPublicPersonaContext,
  isWorkspaceActiveForCron,
  MAX_CRON_WINDOW_DAYS,
  MIN_CRON_WINDOW_DAYS,
} from "@/lib/lead/contracts";
import { classifyDailySignals } from "@/lib/lead/daily-delta";
import { collectPublicSignalsForPersona, synthesizeBriefSnapshot } from "@/lib/lead/monitor";
import { upsertBriefSnapshot } from "@/lib/lead/store";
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
    p_stage: "collect",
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
        const [workspaceResult, profileResult, competitorResult] = await Promise.all([
          db.from("workspaces").select("last_active_at").eq("id", workspace_id).maybeSingle(),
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
        ]);

        if (workspaceResult.error || profileResult.error || competitorResult.error) {
          throw new Error("Could not read the workspace scan configuration");
        }
        const { data: ws } = workspaceResult;
        const { data: profileRow } = profileResult;
        const { data: comps } = competitorResult;
        const lastActive = (ws as { last_active_at?: string | null } | null)?.last_active_at;
        if (!isWorkspaceActiveForCron(lastActive, new Date(), days)) {
          const { error: statusError } = await db
            .from("daily_monitor_runs")
            .update({ status: "skipped_inactive", detail: "outside active window" })
            .eq("run_day", run_day)
            .eq("stage", "collect")
            .eq("workspace_id", workspace_id);
          if (statusError) throw new Error("Could not save monitor status");
          return "skipped_inactive";
        }

        const profilePayload = (profileRow as { payload?: unknown } | null)?.payload;
        const profile = isBusinessProfile(profilePayload) ? profilePayload : null;
        const compNames = ((comps ?? []) as Array<{ name?: string }>)
          .map((c) => c.name ?? "")
          .filter(Boolean);
        const publicPersona = extractPublicPersonaContext(profile, compNames);

        if (!publicPersona) {
          const { error: statusError } = await db
            .from("daily_monitor_runs")
            .update({ status: "done", signals_count: 0, detail: "no public persona yet" })
            .eq("run_day", run_day)
            .eq("stage", "collect")
            .eq("workspace_id", workspace_id);
          if (statusError) throw new Error("Could not save monitor status");
          return "done:empty";
        }

        const since = new Date(Date.parse(`${run_day}T00:00:00Z`) - 7 * 86_400_000)
          .toISOString()
          .slice(0, 10);
        const [collection, history] = await Promise.all([
          collectPublicSignalsForPersona(publicPersona, {
            maxTopics: 3,
            maxAgeDays: 7,
            timeoutMs: 8_000,
          }),
          db
            .from("workspace_brief_snapshots")
            .select("meta,news_highlights")
            .eq("workspace_id", workspace_id)
            .gte("brief_date", since)
            .lt("brief_date", run_day)
            .order("brief_date", { ascending: false })
            .limit(7),
        ]);
        if (history.error) throw new Error("Prior briefs could not be read");
        const previous = history.data ?? [];
        const dailyObservations = classifyDailySignals(collection.signals, previous);
        const signals = dailyObservations.filter((item) => item.deltaTag !== "ALREADY_COVERED");
        const { scanReceipt, errors } = collection;
        scanReceipt.runMode = previous.length ? "delta" : "baseline";
        scanReceipt.previouslyCovered = dailyObservations.length - signals.length;
        scanReceipt.kept = signals.length;
        const { snapshot } = await synthesizeBriefSnapshot({
          publicPersona,
          signals,
          scanReceipt,
          origin: "fallback",
          briefDate: run_day,
          useLlm: false,
        });
        await upsertBriefSnapshot(snapshot, workspace_id, {
          stage: "collect",
          dailyObservations,
          signalsCount: signals.length,
        });

        const { error: statusError } = await db
          .from("daily_monitor_runs")
          .update({
            status: "done",
            signals_count: signals.length,
            detail: errors.slice(0, 2).join("; ").slice(0, 500),
          })
          .eq("run_day", run_day)
          .eq("stage", "collect")
          .eq("workspace_id", workspace_id);
        if (statusError) throw new Error("Could not save monitor status");

        return `done:${signals.length}`;
      } catch (err) {
        const { error: statusError } = await db
          .from("daily_monitor_runs")
          .update({
            status: "failed",
            detail: err instanceof Error ? err.message.slice(0, 480) : "collect failed",
          })
          .eq("run_day", run_day)
          .eq("stage", "collect")
          .eq("workspace_id", workspace_id);
        if (statusError) return "failed:status";
        return "failed";
      }
    }),
  );

  return Response.json(
    { stage: "collect", claimed: rows.length, outcomes },
    {
      status: outcomes.some((outcome) => outcome.startsWith("failed")) ? 503 : 200,
    },
  );
}
