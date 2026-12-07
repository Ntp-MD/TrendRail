import "server-only";

import {
  extractPilotPrice,
  fetchPilotPage,
  normalizePilotUrl,
} from "@/lib/analysis/competitor-url-source";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

const targets = "competitor_url_targets";
const observations = "competitor_url_observations";
const successful = ["baseline", "changed", "unchanged"];
const runExpiryMs = 90_000;
type Status =
  | "running"
  | "baseline"
  | "changed"
  | "unchanged"
  | "failed"
  | "ambiguous"
  | "unsupported"
  | "read_failed"
  | "field_not_found";
type Observation = { value: number; excerpt: string; checkedAt: string; url: string };
export type CheckResult = {
  status: Status;
  runId: string;
  scheduled?: boolean;
  interrupted?: boolean;
  observation?: Observation;
  previous?: Observation;
};
type Row = {
  id: string;
  idempotency_key: string;
  fetch_outcome: string;
  target_id: string;
  status: Status;
  previous_observation_id: string | null;
  comparable_value: number | null;
  excerpt: string;
  checked_at: string;
  created_at: string;
  canonical_url: string;
};
type TargetRow = {
  id: string;
  competitor_id: string;
  canonical_url: string;
  offer_label: string;
  daily_check_enabled: boolean;
};

function observation(row?: Row | null): Observation | undefined {
  if (row?.comparable_value == null) return undefined;
  return {
    value: Number(row.comparable_value),
    excerpt: row.excerpt,
    checkedAt: row.checked_at,
    url: row.canonical_url,
  };
}

function result(row: Row, previous?: Row | null): CheckResult {
  const expired = row.status === "running" && Date.parse(row.created_at) < Date.now() - runExpiryMs;
  return {
    status: expired ? "failed" : row.status,
    runId: row.id,
    ...(row.idempotency_key?.startsWith("daily:") ? { scheduled: true } : {}),
    ...(expired || row.fetch_outcome === "expired" ? { interrupted: true } : {}),
    observation: observation(row),
    previous: observation(previous),
  };
}

async function resultWithPrevious(workspaceId: string, row: Row): Promise<CheckResult> {
  const prior = row.previous_observation_id
    ? await supabaseAdmin()
        .from(observations)
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("target_id", row.target_id)
        .eq("id", row.previous_observation_id)
        .maybeSingle()
    : null;
  if (prior?.error) throw prior.error;
  return result(row, prior?.data);
}

export async function readCompetitorUrlResult(
  workspaceId: string,
  targetId: string,
  runId: string,
): Promise<CheckResult | null> {
  const { data, error } = await supabaseAdmin()
    .from(observations)
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("target_id", targetId)
    .eq("id", runId)
    .maybeSingle();
  if (error) throw error;
  return data ? resultWithPrevious(workspaceId, data) : null;
}

export async function readCompetitorUrlTargets(workspaceId: string) {
  if (appVariant() !== "prod" || !workspaceId || (await activeWorkspaceId()) !== workspaceId)
    return [];
  const db = supabaseAdmin();
  const { data, error } = await db
    .from(targets)
    .select(
      "id,competitor_id,canonical_url,offer_label,daily_check_enabled,competitor_url_observations(*)",
    )
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .order("created_at", { referencedTable: observations, ascending: false })
    .limit(1, { referencedTable: observations });
  if (error?.code === "PGRST205" || error?.code === "42P01") return [];
  if (error) throw error;
  const rows = data as (TargetRow & { competitor_url_observations: Row[] })[];
  const ids = rows.flatMap(
    (row) => row.competitor_url_observations[0]?.previous_observation_id ?? [],
  );
  const previous = ids.length
    ? await db.from(observations).select("*").eq("workspace_id", workspaceId).in("id", ids)
    : null;
  if (previous?.error) throw previous.error;
  const byId = new Map((previous?.data ?? []).map((row: Row) => [row.id, row]));
  return rows.map((row) => {
    const latest = row.competitor_url_observations[0];
    const prior = latest ? byId.get(latest.previous_observation_id ?? "") : undefined;
    return {
      id: row.id,
      competitorId: row.competitor_id,
      url: row.canonical_url,
      offerLabel: row.offer_label,
      dailyCheckEnabled: row.daily_check_enabled,
      latest: latest ? result(latest, prior?.target_id === row.id ? prior : undefined) : null,
    };
  });
}

export async function saveCompetitorUrlTarget(
  workspaceId: string,
  actorId: string,
  input: { competitorId: string; url: string; offerLabel: string },
) {
  const db = supabaseAdmin();
  const url = normalizePilotUrl(input.url).href;
  const offerLabel = input.offerLabel.trim().replace(/\s+/g, " ");
  const offerKey = offerLabel.normalize("NFKC").toLowerCase();
  if (!offerKey || offerKey.length > 120 || offerLabel.length > 160)
    throw new Error("Invalid offer");
  const { data: competitor, error: competitorError } = await db
    .from("competitors")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("id", input.competitorId)
    .eq("confirmed", true)
    .maybeSingle();
  if (competitorError) throw competitorError;
  if (!competitor) return null;
  const { data, error } = await db
    .from(targets)
    .upsert(
      {
        workspace_id: workspaceId,
        competitor_id: input.competitorId,
        url,
        canonical_url: url,
        offer_key: offerKey,
        offer_label: offerLabel,
        created_by: actorId,
      },
      { onConflict: "workspace_id,competitor_id,canonical_url,offer_key" },
    )
    .select("id")
    .single();
  if (error) throw error;
  return { targetId: String(data.id) };
}

export async function setCompetitorUrlDailyCheck(
  workspaceId: string,
  targetId: string,
  enabled: boolean,
) {
  const db = supabaseAdmin();
  if (enabled) {
    const target = await db
      .from(targets)
      .select("id,competitors!inner(confirmed)")
      .eq("workspace_id", workspaceId)
      .eq("id", targetId)
      .eq("competitors.confirmed", true)
      .maybeSingle();
    if (target.error) throw target.error;
    if (!target.data) return null;

    const baseline = await db
      .from(observations)
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("target_id", targetId)
      .in("status", successful)
      .limit(1)
      .maybeSingle();
    if (baseline.error) throw baseline.error;
    if (!baseline.data) return null;
  }

  const { data, error } = await db
    .from(targets)
    .update({ daily_check_enabled: enabled })
    .eq("workspace_id", workspaceId)
    .eq("id", targetId)
    .select("daily_check_enabled")
    .maybeSingle();
  if (error) throw error;
  return data ? { enabled: data.daily_check_enabled } : null;
}

export async function checkCompetitorUrl(
  workspaceId: string,
  targetId: string,
  idempotencyKey: string,
  scheduled = false,
): Promise<CheckResult | null> {
  const db = supabaseAdmin();
  const eligibleTarget = () => {
    const query = db
      .from(targets)
      .select(
        "id,canonical_url,offer_label,competitors!inner(confirmed),workspaces!inner(deleted_at)",
      )
      .eq("workspace_id", workspaceId)
      .eq("id", targetId)
      .eq("competitors.confirmed", true);
    if (scheduled) query.eq("daily_check_enabled", true).is("workspaces.deleted_at", null);
    return query.maybeSingle();
  };
  const target = await eligibleTarget();
  if (target.error) throw target.error;
  if (!target.data) return null;

  const stale = await db
    .from(observations)
    .update({ status: "failed", fetch_outcome: "expired" })
    .eq("workspace_id", workspaceId)
    .eq("target_id", targetId)
    .eq("status", "running")
    .lt("created_at", new Date(Date.now() - runExpiryMs).toISOString());
  if (stale.error) throw stale.error;
  const claim = await db
    .from(observations)
    .insert({
      workspace_id: workspaceId,
      target_id: targetId,
      idempotency_key: idempotencyKey,
    })
    .select("id")
    .single();
  if (claim.error?.code === "23505") {
    const replay = await db
      .from(observations)
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (replay.error) throw replay.error;
    if (replay.data) {
      return replay.data.target_id === targetId
        ? resultWithPrevious(workspaceId, replay.data)
        : null;
    }
    const latest = await db
      .from(observations)
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("target_id", targetId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest.error) throw latest.error;
    return latest.data ? resultWithPrevious(workspaceId, latest.data) : null;
  }
  if (claim.error) throw claim.error;

  // Read the baseline after claiming, so a just-finished check cannot race this comparison.
  const prior = await db
    .from(observations)
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("target_id", targetId)
    .in("status", successful)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (prior.error) throw prior.error;
  const current = scheduled ? await eligibleTarget() : target;
  if (current.error) throw current.error;
  if (!current.data) {
    const skipped = await db
      .from(observations)
      .update({ status: "failed", fetch_outcome: "no_longer_eligible" })
      .eq("workspace_id", workspaceId)
      .eq("target_id", targetId)
      .eq("id", claim.data.id)
      .eq("status", "running");
    if (skipped.error) throw skipped.error;
    return null;
  }
  let fetched: Awaited<ReturnType<typeof fetchPilotPage>>;
  try {
    fetched = await fetchPilotPage(current.data.canonical_url);
  } catch {
    const failed = await db
      .from(observations)
      .update({ status: "failed", fetch_outcome: "error" })
      .eq("workspace_id", workspaceId)
      .eq("target_id", targetId)
      .eq("id", claim.data.id)
      .eq("status", "running");
    if (failed.error) throw failed.error;
    return { status: "failed", runId: claim.data.id };
  }
  const price =
    fetched.status === "ok" ? extractPilotPrice(fetched.body, current.data.offer_label) : fetched;
  const status =
    price.status === "ok"
      ? !prior.data
        ? "baseline"
        : Number(prior.data.comparable_value) === price.value
          ? "unchanged"
          : "changed"
      : price.status;
  const final = await db
    .from(observations)
    .update({
      status,
      previous_observation_id: prior.data?.id ?? null,
      comparable_value: price.status === "ok" ? price.value : null,
      excerpt: price.status === "ok" ? price.excerpt : "",
      canonical_url: current.data.canonical_url,
      http_status: fetched.httpStatus,
      fetch_outcome: price.status,
      checked_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("target_id", targetId)
    .eq("id", claim.data.id)
    .eq("status", "running")
    .select("*")
    .single();
  if (final.error) throw final.error;
  return result(final.data, prior.data);
}
