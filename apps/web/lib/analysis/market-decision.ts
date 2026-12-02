"use server";

import { revalidatePath } from "next/cache";
import { readBusinessProfileResult } from "@/lib/ai/store";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { readLatestMarketBriefRun } from "@/lib/data/market-brief-runs";
import {
  type CandidateDecision,
  confirmMarketCandidate,
  setMarketCandidateDecision,
} from "@/lib/data/market-decisions";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { assertWritable } from "@/lib/variant";
import { activeWorkspaceId, requireWorkspacePermission } from "@/lib/workspaces/scoped";
import { discoverMarketCandidates } from "./market-candidates";
import { marketScopeKey } from "./market-plan";

export async function decideMarketCandidate(
  workspace: string,
  findingId: string,
  decision: CandidateDecision,
): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  if (!workspace || (await activeWorkspaceId()) !== workspace)
    throw new Error("Workspace unavailable");
  if (typeof findingId !== "string" || !findingId || findingId.length > 128)
    throw new Error("Invalid candidate");
  if (decision !== "confirmed" && decision !== "dismissed") throw new Error("Invalid decision");

  const [latest, competitors, business, settings] = await Promise.all([
    readLatestMarketBriefRun(workspace),
    readCompetitorsResult(),
    readBusinessProfileResult(),
    getIntegrationSettings(workspace),
  ]);
  if (!latest || business.status === "error" || competitors.status === "error")
    throw new Error("Market brief unavailable");
  const profile = business.status === "ok" ? business.value : null;
  const enabled = new Set(settings.filter((row) => row.enabled).map((row) => row.sourceId));
  if (marketScopeKey({ profile, enabled, publicTopic: latest.publicTopic }) !== latest.scopeKey)
    throw new Error("Market brief scope changed");
  const knownUrls =
    competitors.status === "ok"
      ? competitors.value
          .filter((record) => record.workspaceId === workspace)
          .flatMap((record) => record.urls)
      : [];
  const candidate = discoverMarketCandidates({
    plan: {
      scopeKey: latest.scopeKey,
      questions: latest.plan.questions,
      gaps: latest.plan.gaps,
    },
    run: {
      questions: latest.questions,
      attempts: latest.attempts,
      findings: latest.findings,
      gaps: latest.gaps,
    },
    knownUrls,
    profile,
    topic: latest.publicTopic,
  }).find((entry) => entry.findingId === findingId);
  if (!candidate) throw new Error("Candidate unavailable");

  if (decision === "confirmed") {
    const competitorId = await confirmMarketCandidate({
      workspaceId: workspace,
      name: candidate.name,
      url: candidate.url,
      reason: candidate.reason,
    });
    await setMarketCandidateDecision({
      workspaceId: workspace,
      candidateKey: candidate.key,
      name: candidate.name,
      url: candidate.url,
      decision,
      competitorId,
    });
  } else {
    await setMarketCandidateDecision({
      workspaceId: workspace,
      candidateKey: candidate.key,
      name: candidate.name,
      url: candidate.url,
      decision,
      competitorId: null,
    });
  }
  revalidatePath("/live");
}
