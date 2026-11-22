import "server-only";

import { USAGE_KIND } from "@/lib/ai/store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, writeScope } from "@/lib/workspaces/scoped";

/** Shared daily LLM budget per workspace across all kinds (conclusion/content/plan). */
export const AI_QUOTA_LIMIT = 20;

export type QuotaStatus = {
  used: number;
  limit: number;
  remaining: number;
};

export function usageDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function status(used: number): QuotaStatus {
  const clamped = Math.max(0, used);
  return { used: clamped, limit: AI_QUOTA_LIMIT, remaining: Math.max(0, AI_QUOTA_LIMIT - clamped) };
}

/** Today's usage count; mockup skips DB and reports a full quota. */
export async function readQuota(): Promise<QuotaStatus> {
  if (appVariant() === "mockup") return status(0);
  const workspaceId = await activeWorkspaceId();
  if (!workspaceId) throw new Error("workspace context missing");
  const { data, error } = await supabaseAdmin()
    .from("ai_outputs")
    .select("payload")
    .eq("workspace_id", workspaceId)
    .eq("kind", USAGE_KIND)
    .eq("scope_key", usageDateKey())
    .maybeSingle();
  if (error) throw new Error(`usage read: ${error.message}`);
  const count = Number((data?.payload as { count?: unknown } | null)?.count) || 0;
  return status(count);
}

/**
 * Increment today's usage after a successful LLM call (regenerations count too —
 * it counts calls, not rows). Soft limit under concurrent clicks, accepted per plan.
 * Mockup skips DB.
 */
export async function incrementQuota(): Promise<QuotaStatus> {
  if (appVariant() === "mockup") return status(0);
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const date = usageDateKey();
  const { data, error } = await supabaseAdmin()
    .from("ai_outputs")
    .select("payload")
    .eq("workspace_id", scope.workspaceId)
    .eq("kind", USAGE_KIND)
    .eq("scope_key", date)
    .maybeSingle();
  if (error) throw new Error(`usage read: ${error.message}`);
  const count = Number((data?.payload as { count?: unknown } | null)?.count) || 0;
  const next = await supabaseAdmin()
    .from("ai_outputs")
    .upsert(
      {
        workspace_id: scope.workspaceId,
        kind: USAGE_KIND,
        scope_key: date,
        payload: { count: count + 1 },
      },
      { onConflict: "workspace_id,kind,scope_key" },
    );
  if (next.error) throw new Error(`usage write: ${next.error.message}`);
  return status(count + 1);
}
