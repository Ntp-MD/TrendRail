import "server-only";

import type { MarketComparison } from "@/lib/analysis/market-compare";
import type { MarketQuestion } from "@/lib/analysis/market-plan";
import type { MarketAttempt, MarketFinding, MarketQuestionRun } from "@/lib/analysis/market-run";
import { supabaseAdmin } from "@/lib/supabase/server";

export type MarketBriefStatus =
  | "found"
  | "empty"
  | "failed"
  | "disabled"
  | "no-profile"
  | "running";

export type MarketBriefResult = {
  version: 2;
  status: MarketBriefStatus;
  name: string;
  scopeKey: string;
  checkedAt: string;
  plan: { questions: MarketQuestion[]; gaps: string[] };
  questions: MarketQuestionRun[];
  attempts: MarketAttempt[];
  findings: MarketFinding[];
  gaps: string[];
  comparison?: MarketComparison;
};

export type MarketBriefRunOutcome =
  | { kind: "started"; runId: string }
  | { kind: "busy" }
  | { kind: "replay"; result: MarketBriefResult };

const STATUSES = new Set<MarketBriefStatus>([
  "found",
  "empty",
  "failed",
  "disabled",
  "no-profile",
  "running",
]);

const STALE_RUN_MS = 10 * 60 * 1000;

function staleResult(scopeKey: string, subject: string): MarketBriefResult {
  return {
    version: 2,
    status: "failed",
    name: subject.slice(0, 120),
    scopeKey,
    checkedAt: new Date().toISOString(),
    plan: { questions: [], gaps: ["run-failed"] },
    questions: [],
    attempts: [],
    findings: [],
    gaps: ["run-failed"],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isMarketBriefResult(value: unknown): value is MarketBriefResult {
  if (!isRecord(value) || value.version !== 2) return false;
  if (typeof value.status !== "string" || !STATUSES.has(value.status as MarketBriefStatus)) {
    return false;
  }
  if (
    typeof value.name !== "string" ||
    typeof value.scopeKey !== "string" ||
    typeof value.checkedAt !== "string"
  ) {
    return false;
  }
  if (
    !isRecord(value.plan) ||
    !Array.isArray(value.plan.questions) ||
    !Array.isArray(value.plan.gaps)
  ) {
    return false;
  }
  if (
    !Array.isArray(value.questions) ||
    !Array.isArray(value.attempts) ||
    !Array.isArray(value.findings) ||
    !Array.isArray(value.gaps)
  ) {
    return false;
  }
  return value.findings.every(
    (finding) =>
      isRecord(finding) &&
      typeof finding.id === "string" &&
      typeof finding.url === "string" &&
      typeof finding.title === "string" &&
      typeof finding.body === "string" &&
      typeof finding.published === "string",
  );
}

/**
 * Claim one run per workspace and idempotency key. A repeated key never starts a second
 * provider search: a finished run replays its stored result and a running one reports busy.
 */
export async function beginMarketBriefRun(input: {
  workspaceId: string;
  idempotencyKey: string;
  scopeKey: string;
  subject: string;
  request: Record<string, unknown>;
}): Promise<MarketBriefRunOutcome> {
  const client = supabaseAdmin();
  const { data: active, error: activeError } = await client
    .from("market_brief_runs")
    .select("id,created_at")
    .eq("workspace_id", input.workspaceId)
    .eq("scope_key", input.scopeKey)
    .eq("status", "running")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (activeError) throw new Error(`market brief claim: ${activeError.message}`);
  if (active) {
    const created = Date.parse(String(active.created_at ?? ""));
    if (Number.isFinite(created) && Date.now() - created < STALE_RUN_MS) return { kind: "busy" };
    const { error: staleError } = await client
      .from("market_brief_runs")
      .update({
        status: "failed",
        result: staleResult(input.scopeKey, input.subject),
      })
      .eq("id", active.id)
      .eq("status", "running");
    if (staleError) throw new Error(`market brief claim: ${staleError.message}`);
  }

  const { data, error } = await client
    .from("market_brief_runs")
    .insert({
      workspace_id: input.workspaceId,
      idempotency_key: input.idempotencyKey,
      scope_key: input.scopeKey,
      subject: input.subject,
      request: input.request,
    })
    .select("id")
    .maybeSingle();
  if (!error) return { kind: "started", runId: String(data?.id ?? "") };
  if (error.code !== "23505") throw new Error(`market brief claim: ${error.message}`);

  const { data: existing, error: readError } = await client
    .from("market_brief_runs")
    .select("status,result")
    .eq("workspace_id", input.workspaceId)
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();
  if (readError) throw new Error(`market brief replay: ${readError.message}`);
  if (
    existing &&
    (existing.status === "done" || existing.status === "failed") &&
    isMarketBriefResult(existing.result)
  ) {
    return { kind: "replay", result: existing.result };
  }
  return { kind: "busy" };
}

export async function finishMarketBriefRun(input: {
  workspaceId: string;
  idempotencyKey: string;
  status: "done" | "failed";
  result: MarketBriefResult;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("market_brief_runs")
    .update({ status: input.status, result: input.result })
    .eq("workspace_id", input.workspaceId)
    .eq("idempotency_key", input.idempotencyKey)
    .eq("status", "running");
  if (error) throw new Error(`market brief finish: ${error.message}`);
}

/** Previous successful run with the same scope, excluding the row just claimed. */
export async function readPreviousMarketBriefRun(
  workspaceId: string,
  scopeKey: string,
  currentRunId: string,
): Promise<MarketBriefResult | null> {
  try {
    const { data, error } = await supabaseAdmin()
      .from("market_brief_runs")
      .select("result")
      .eq("workspace_id", workspaceId)
      .eq("scope_key", scopeKey)
      .eq("status", "done")
      .neq("id", currentRunId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data || !isMarketBriefResult((data as { result?: unknown }).result)) return null;
    return (data as { result: MarketBriefResult }).result;
  } catch {
    return null;
  }
}

/** Latest successful brief for the Overview; malformed or missing rows read as null. */
export async function readLatestMarketBriefRun(
  workspaceId: string,
): Promise<(MarketBriefResult & { publicTopic?: string }) | null> {
  try {
    const { data, error } = await supabaseAdmin()
      .from("market_brief_runs")
      .select("result,request")
      .eq("workspace_id", workspaceId)
      .eq("status", "done")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const { result, request } = data as { result?: unknown; request?: unknown };
    if (!isMarketBriefResult(result)) return null;
    return isRecord(request) && typeof request.topic === "string"
      ? { ...result, publicTopic: request.topic }
      : result;
  } catch {
    return null;
  }
}
