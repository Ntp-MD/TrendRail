import { timingSafeEqual } from "node:crypto";
import { isBusinessProfile } from "@/lib/ai/contracts";
import {
  ACTIVE_CRON_WINDOW_DAYS,
  type BriefNewsHighlight,
  extractPublicPersonaContext,
  MAX_CRON_WINDOW_DAYS,
  MIN_CRON_WINDOW_DAYS,
} from "@/lib/lead/contracts";
import { type CollectedPublicSignal, synthesizeBriefSnapshot } from "@/lib/lead/monitor";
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
        const [{ data: profileRow }, { data: comps }, { data: snapRow }] = await Promise.all([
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
            .select("news_highlights")
            .eq("workspace_id", workspace_id)
            .eq("brief_date", run_day)
            .maybeSingle(),
        ]);

        const profilePayload = (profileRow as { payload?: unknown } | null)?.payload;
        const profile = isBusinessProfile(profilePayload) ? profilePayload : null;
        const compNames = ((comps ?? []) as Array<{ name?: string }>)
          .map((c) => c.name ?? "")
          .filter(Boolean);
        const publicPersona = extractPublicPersonaContext(profile, compNames);

        if (!publicPersona) {
          await db
            .from("daily_monitor_runs")
            .update({ status: "done", detail: "no public persona" })
            .eq("run_day", run_day)
            .eq("stage", "brief")
            .eq("workspace_id", workspace_id);
          return "done:empty";
        }

        const rawHighlights = Array.isArray(
          (snapRow as { news_highlights?: unknown } | null)?.news_highlights,
        )
          ? ((snapRow as { news_highlights: BriefNewsHighlight[] }).news_highlights)
          : [];

        const signals: CollectedPublicSignal[] = rawHighlights.map((h) => ({
          title: h.title,
          summary: h.summary,
          url: h.url,
          sourceLabel: h.sourceLabel,
          category: h.category,
          publishedAt: h.publishedAt,
        }));

        const { snapshot, suggestedTodos, usedLlm, quotaSkipped } = await synthesizeBriefSnapshot({
          publicPersona,
          signals,
          origin: "cron",
          briefDate: run_day,
          useLlm: true,
          workspaceId: workspace_id,
          quotaBucket: "cron",
        });

        if (quotaSkipped) {
          await db
            .from("daily_monitor_runs")
            .update({ status: "skipped_quota", detail: "cron monthly quota exhausted" })
            .eq("run_day", run_day)
            .eq("stage", "brief")
            .eq("workspace_id", workspace_id);
          return "skipped_quota";
        }

        const briefId = await upsertBriefSnapshot(snapshot, workspace_id, {
          stage: "brief",
          usedLlm,
        });

        for (let i = 0; i < Math.min(2, suggestedTodos.length); i++) {
          const todo = suggestedTodos[i]!;
          await db.from("workspace_todos").upsert(
            {
              workspace_id,
              brief_id: briefId,
              title: todo.title,
              rationale: todo.rationale,
              priority: todo.priority,
              status: "pending",
              source_kind: "cron",
              evidence_urls: todo.evidenceUrls,
              idempotency_key: `cron:${run_day}:${i}`,
            },
            { onConflict: "workspace_id,idempotency_key" },
          );
        }

        await db
          .from("daily_monitor_runs")
          .update({
            status: "done",
            signals_count: signals.length,
            detail: usedLlm ? "llm_brief" : "fallback_brief",
          })
          .eq("run_day", run_day)
          .eq("stage", "brief")
          .eq("workspace_id", workspace_id);

        return usedLlm ? "done:llm" : "done:fallback";
      } catch (err) {
        await db
          .from("daily_monitor_runs")
          .update({
            status: "failed",
            detail: err instanceof Error ? err.message.slice(0, 480) : "brief failed",
          })
          .eq("run_day", run_day)
          .eq("stage", "brief")
          .eq("workspace_id", workspace_id);
        return "failed";
      }
    }),
  );

  return Response.json({ stage: "brief", claimed: rows.length, outcomes });
}
