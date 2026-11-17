import "server-only";

import { AI_OUTPUT_KINDS, progressFrom, type StartProgress } from "@/lib/get-started-core";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

/**
 * How far this workspace got through the Get Started checklist.
 * Mockup: fixed partial state so the card is auditable offline.
 * Prod: one ai_outputs read (kinds only, no payloads). Never throws — a failed read
 * degrades to "nothing done yet" rather than breaking the page.
 */
export async function getStartProgress(hasItems: boolean): Promise<StartProgress> {
  if (appVariant() === "mockup") return progressFrom(true, ["profile"]);
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return progressFrom(hasItems, []);
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("kind")
      .eq("workspace_id", workspaceId)
      .in("kind", [...AI_OUTPUT_KINDS]);
    if (error || !data) return progressFrom(hasItems, []);
    return progressFrom(
      hasItems,
      (data as { kind: string }[]).map((row) => row.kind),
    );
  } catch {
    return progressFrom(hasItems, []);
  }
}
