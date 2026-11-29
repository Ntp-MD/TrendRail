import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

export type CandidateDecision = "confirmed" | "dismissed";

export async function readMarketCandidateDecisions(
  workspaceId: string,
): Promise<Map<string, CandidateDecision>> {
  const result = new Map<string, CandidateDecision>();
  try {
    const { data, error } = await supabaseAdmin()
      .from("market_candidate_decisions")
      .select("candidate_key,decision")
      .eq("workspace_id", workspaceId);
    if (error) return result;
    for (const row of (data ?? []) as Array<{ candidate_key?: unknown; decision?: unknown }>) {
      if (typeof row.candidate_key !== "string") continue;
      if (row.decision !== "confirmed" && row.decision !== "dismissed") continue;
      result.set(row.candidate_key, row.decision);
    }
    return result;
  } catch {
    return result;
  }
}

export async function setMarketCandidateDecision(input: {
  workspaceId: string;
  candidateKey: string;
  name: string;
  url: string;
  decision: CandidateDecision;
  competitorId?: string | null;
  actorId?: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("market_candidate_decisions")
    .upsert(
      {
        workspace_id: input.workspaceId,
        candidate_key: input.candidateKey,
        name: input.name.slice(0, 120),
        url: input.url.slice(0, 2048),
        decision: input.decision,
        competitor_id: input.competitorId ?? null,
        decided_by: input.actorId ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,candidate_key" },
    );
  if (error) throw new Error(`market decision: ${error.message}`);
}

/** Confirm a suggested candidate through the existing competitor registry. */
export async function confirmMarketCandidate(input: {
  workspaceId: string;
  name: string;
  url: string;
  reason: string;
  actorId?: string | null;
}): Promise<string> {
  const name = (input.name.trim() || input.url).slice(0, 120);
  const nameKey = name.toLowerCase();
  const client = supabaseAdmin();
  const { data: existing, error: readError } = await client
    .from("competitors")
    .select("id,urls")
    .eq("workspace_id", input.workspaceId)
    .eq("name_key", nameKey)
    .maybeSingle();
  if (readError) throw new Error(`competitor read: ${readError.message}`);
  if (existing) {
    const urls = Array.isArray(existing.urls)
      ? existing.urls.filter((value): value is string => typeof value === "string")
      : [];
    if (!urls.includes(input.url)) urls.push(input.url);
    const { error } = await client
      .from("competitors")
      .update({ confirmed: true, urls })
      .eq("id", existing.id)
      .eq("workspace_id", input.workspaceId);
    if (error) throw new Error(`competitor update: ${error.message}`);
    return String(existing.id);
  }
  const { data, error } = await client
    .from("competitors")
    .insert({
      workspace_id: input.workspaceId,
      name,
      urls: [input.url],
      category: "discovered",
      notes: input.reason.slice(0, 500),
      confirmed: true,
      created_by: input.actorId ?? null,
    })
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error(error?.message || "competitor write failed");
  return String(data.id);
}
