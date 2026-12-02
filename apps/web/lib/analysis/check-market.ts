"use server";

import { revalidatePath } from "next/cache";
import { readBusinessProfileResult } from "@/lib/ai/store";
import { collectReachWeb } from "@/lib/collect/agent-reach";
import { collectGnews } from "@/lib/collect/sources";
import { readCompetitorsResult } from "@/lib/data/competitors";
import {
  beginMarketBriefRun,
  finishMarketBriefRun,
  type MarketBriefResult,
  readPreviousMarketBriefRun,
} from "@/lib/data/market-brief-runs";
import { getIntegrationSettings } from "@/lib/integrations/settings";
import { assertWritable } from "@/lib/variant";
import { activeWorkspaceId, requireWorkspacePermission } from "@/lib/workspaces/scoped";
import { corroborateMarketDiscovery } from "./market-candidates";
import { compareMarketRuns } from "./market-compare";
import { buildMarketPlan, marketTopicParts } from "./market-plan";
import { type MarketEvidence, runMarketPlan } from "./market-run";

const REQUEST_KEY = /^[A-Za-z0-9:_-]{16,128}$/;

export async function checkMarketSources(
  workspace: string,
  publicTopic: string,
  requestKey: string,
): Promise<MarketBriefResult> {
  assertWritable();
  async function authorize() {
    await requireWorkspacePermission("collect.run");
    if (!workspace || (await activeWorkspaceId()) !== workspace)
      throw new Error("Workspace unavailable");
  }
  await authorize();
  if (typeof publicTopic !== "string" || publicTopic.length > 256) throw new Error("Invalid topic");
  if (typeof requestKey !== "string" || !REQUEST_KEY.test(requestKey))
    throw new Error("Invalid request key");

  const profileResult = await readBusinessProfileResult();
  if (profileResult.status === "error") throw new Error("Business profile unavailable");
  const profile = profileResult.status === "ok" ? profileResult.value : null;
  const [settings, competitorRecords] = await Promise.all([
    getIntegrationSettings(workspace),
    readCompetitorsResult(),
  ]);
  const competitors =
    competitorRecords.status === "ok"
      ? competitorRecords.value.filter(
          (record) => record.confirmed && record.workspaceId === workspace,
        )
      : [];
  const enabled = new Set(settings.filter((row) => row.enabled).map((row) => row.sourceId));
  const plan = buildMarketPlan({ profile, competitors, enabled, publicTopic });
  if (competitorRecords.status === "error") {
    plan.gaps = [...plan.gaps.filter((gap) => gap !== "no-competitors"), "competitors-unavailable"];
  }
  const checkedAt = new Date().toISOString();
  const name = (profile?.business_name || profile?.products || publicTopic || "Market brief")
    .trim()
    .slice(0, 120);
  const base = {
    version: 2 as const,
    name,
    scopeKey: plan.scopeKey,
    checkedAt,
    plan: { questions: plan.questions, gaps: plan.gaps },
    questions: [],
    attempts: [],
    findings: [],
    gaps: plan.gaps,
  };

  if (!profile?.products && !profile?.audience && !profile?.market && !publicTopic.trim()) {
    return { ...base, status: "no-profile" };
  }
  if (!plan.questions.length) {
    return { ...base, status: "disabled" };
  }

  const subject = (plan.questions[0]?.query || name).slice(0, 256);
  const claim = await beginMarketBriefRun({
    workspaceId: workspace,
    idempotencyKey: requestKey,
    scopeKey: plan.scopeKey,
    subject,
    request: { topic: publicTopic.trim() },
  });
  if (claim.kind === "replay") return claim.result;
  if (claim.kind === "busy") return { ...base, status: "running" };

  async function persist(result: MarketBriefResult): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await finishMarketBriefRun({
          workspaceId: workspace,
          idempotencyKey: requestKey,
          status: result.status === "failed" ? "failed" : "done",
          result,
        });
        return true;
      } catch {
        // Retry once; a repeated provider call would be worse than a slow save.
      }
    }
    return false;
  }

  try {
    const previous = claim.runId
      ? await readPreviousMarketBriefRun(workspace, plan.scopeKey, claim.runId).catch(() => null)
      : null;
    const previousQuestions = new Map(
      (previous?.plan.questions ?? []).map((question) => [question.id, question.query]),
    );
    const recentEvidence: MarketEvidence[] = previous
      ? previous.findings.map((finding) => ({
          url: finding.url,
          title: finding.title,
          body: finding.body,
          published: finding.published,
          source: finding.source,
          author: finding.author,
          observedAt: finding.observedAt,
          query: previousQuestions.get(finding.questionId),
          corroboration: finding.corroboration,
        }))
      : [];
    const search = async (source: "web" | "gnews", query: string): Promise<MarketEvidence[]> => {
      const batch =
        source === "gnews" ? await collectGnews(query, 30) : await collectReachWeb(query);
      if (batch.errors.length) throw new Error(batch.errors.join(", "));
      const observedAt = new Date().toISOString();
      return batch.items.map(({ url, title, body, published, source, author }) => ({
        url,
        title,
        body,
        published,
        source,
        author,
        observedAt,
      }));
    };
    const topicParts = marketTopicParts(publicTopic);
    let discoveryOffer = profile?.products;
    if (publicTopic.trim()) {
      const firstRun = !profile?.products || !profile.audience || !profile.market;
      const structured = topicParts.length === 3 || topicParts.length === 4;
      discoveryOffer =
        structured || (firstRun && topicParts.length === 1) ? topicParts[0] : undefined;
    }
    const baseRun = await runMarketPlan({
      plan,
      discoveryOffer,
      goals: profile?.goals ? [profile.goals] : [],
      recentEvidence,
      authorize,
      search,
    });
    const hadFailure = baseRun.attempts.some((attempt) => attempt.outcome === "failed");
    const run =
      enabled.has("web") && competitorRecords.status !== "error"
        ? await corroborateMarketDiscovery({
            plan,
            run: baseRun,
            profile,
            topic: publicTopic,
            knownUrls:
              competitorRecords.status === "ok"
                ? competitorRecords.value
                    .filter((record) => record.workspaceId === workspace)
                    .flatMap((record) => record.urls)
                : [],
            authorize,
            search: (query) => search("web", query),
          })
        : baseRun;
    const status = hadFailure
      ? "failed"
      : run.findings.length
        ? "found"
        : run.attempts.length
          ? "empty"
          : "disabled";
    const result: MarketBriefResult = {
      version: 2,
      status,
      name,
      scopeKey: plan.scopeKey,
      checkedAt,
      plan: { questions: plan.questions, gaps: plan.gaps },
      questions: run.questions,
      attempts: run.attempts,
      findings: run.findings,
      gaps: run.gaps,
      comparison: compareMarketRuns(previous?.findings ?? null, run.findings),
    };
    if (!(await persist(result))) {
      return {
        ...result,
        status: "failed",
        gaps: [...new Set([...result.gaps, "save-failed"])],
      };
    }
    revalidatePath("/live");
    return result;
  } catch (error) {
    const failed: MarketBriefResult = {
      version: 2,
      status: "failed",
      name,
      scopeKey: plan.scopeKey,
      checkedAt,
      plan: { questions: plan.questions, gaps: plan.gaps },
      questions: [],
      attempts: [],
      findings: [],
      gaps: [...new Set([...plan.gaps, "run-failed"])],
    };
    await persist(failed);
    throw error;
  }
}
