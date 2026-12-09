import "server-only";
import { isInlineSource } from "@/lib/data/sources";

import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";

import { mergeItems } from "./merge";
import {
  type CollectedItem,
  collectGnews,
  collectGoogleTrends,
  collectWeb,
  collectWikipedia,
  collectYoutube,
} from "./sources";

/**
 * Inline Search Now runner for the stdlib channels, executed via Next `after()` on Vercel.
 *
 * The job is created `queued` and the user is redirected immediately (Model B). This then
 * claims the row atomically (`status = queued` -> `running` with a lease), collects the
 * inline sources (YouTube, GNews, plus dev-only Web search) inline, writes items, and
 * updates the job status so the existing `?job=<id>` polling sees queued -> running -> done.
 *
 * Playwright sources (tiktok/fbads/ttads) cannot run here — no browser in a serverless
 * function. If any were selected they are written back into the payload and the job is
 * returned to `queued`, so the external Node worker picks them up exactly as before.
 */

/**
 * Matches the worker lease default: long enough that a slow collect is never re-claimed,
 * short enough that a terminated serverless invocation is recoverable (both the worker's
 * recovery sweep and the Discard rule key off `lease_until`).
 */
const INLINE_LEASE_MS = 60 * 60_000;
const HOSTED_LEASE_MS = 6 * 60_000;

export type InlineFetchScope = {
  jobId: number;
  q: string;
  keywords?: string[];
  profileId?: string;
  sources: string[];
  maxAgeDays: number;
  workspaceId: string | null;
  ownerId: string;
  executionTarget?: "server" | "device" | "hosted";
};

// Wildcard profile runs stay on ranked feeds. `web` is deliberately excluded so a scheduled
// profile cannot spend a Bing query implicitly; only an explicit Search Now keyword reaches it.
const RANKED_INLINE_SOURCES = new Set(["google_trends", "wikipedia"]);
export const HOSTED_FETCH_STEP_LIMIT = 6;

export function canRunHostedFetch(keywords: string[], sources: string[]): boolean {
  return (
    keywords.length > 0 &&
    sources.length > 0 &&
    keywords.length * sources.length <= HOSTED_FETCH_STEP_LIMIT &&
    sources.every(isInlineSource) &&
    keywords.every((keyword) =>
      keyword === "*"
        ? sources.every((source) => RANKED_INLINE_SOURCES.has(source))
        : Boolean(keyword),
    )
  );
}

function nowIso(): string {
  return new Date().toISOString();
}

function leaseOwner(jobId: number): string {
  return `inline:${jobId}`;
}

/**
 * Take the job only if it is still queued, and stamp a lease. The local worker polls the same
 * rows; without this conditional claim both runners could collect and race completion.
 */
async function claimJob(
  jobId: number,
  owner: string,
  target: "server" | "hosted",
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("jobs")
    .update({
      status: "running",
      started_at: nowIso(),
      progress: 0,
      error: null,
      lease_owner: owner,
      lease_until: new Date(
        Date.now() + (target === "hosted" ? HOSTED_LEASE_MS : INLINE_LEASE_MS),
      ).toISOString(),
    })
    .eq("id", jobId)
    .eq("execution_target", target)
    .eq("status", "queued")
    .select("id");
  if (error) throw new Error(`claim job: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}

/** Update the job only while this runner still owns its lease. */
async function patchOwnedJob(
  jobId: number,
  owner: string,
  body: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("jobs")
    .update(body)
    .eq("id", jobId)
    .eq("lease_owner", owner);
  if (error) throw new Error(`patch job: ${error.message}`);
}

/** Fail-soft progress update: a lost progress write must not abort the collection. */
async function patchProgress(jobId: number, owner: string, body: Record<string, unknown>) {
  try {
    await patchOwnedJob(jobId, owner, body);
  } catch {
    // Progress is advisory; the terminal update below records the real outcome.
  }
}

async function stopHostedJob(jobId: number, owner: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("jobs")
    .select("cancel_requested")
    .eq("id", jobId)
    .eq("lease_owner", owner)
    .eq("execution_target", "hosted")
    .maybeSingle();
  if (error) throw new Error(`read job cancellation: ${error.message}`);
  if (!data) return true;
  if (!data.cancel_requested) return false;
  await patchOwnedJob(jobId, owner, {
    status: "cancelled",
    finished_at: nowIso(),
    lease_owner: null,
    lease_until: null,
  });
  return true;
}

/**
 * Run the inline portion of a fetch job. Never throws: any failure is recorded on the
 * job so the polling UI shows it rather than hanging.
 */
export async function runInlineFetch(scope: InlineFetchScope): Promise<void> {
  // Device jobs belong to a paired customer machine; the inline Vercel runner must not
  // claim them even if a stale caller dispatches one here.
  if (scope.executionTarget === "device") return;
  const { jobId, q, workspaceId, ownerId } = scope;
  const selected = scope.sources.length ? scope.sources : ["youtube"];
  const inlineSources = selected.filter(isInlineSource);
  const workerSources = selected.filter((source) => !isInlineSource(source));
  const keywordList = (scope.keywords?.length ? scope.keywords : [q])
    .map((entry) => entry.trim())
    .filter(Boolean);
  const work = keywordList
    .map((keyword) => ({
      keyword,
      sources:
        keyword === "*"
          ? inlineSources.filter((source) => RANKED_INLINE_SOURCES.has(source))
          : inlineSources,
    }))
    .filter((entry) => entry.sources.length > 0);
  const totalSteps = work.reduce((count, entry) => count + entry.sources.length, 0);

  // Pure-Playwright selection or wildcard with no ranked web source: worker owns this job.
  if (
    !totalSteps ||
    (scope.executionTarget === "hosted" && !canRunHostedFetch(keywordList, selected))
  )
    return;

  const owner = leaseOwner(jobId);
  try {
    if (!(await claimJob(jobId, owner, scope.executionTarget ?? "server"))) return;
  } catch (error) {
    // The row stays queued; the worker can claim it, so do not overwrite its status.
    logEvent("collect_inline_claim_failed", {
      jobId,
      message: error instanceof Error ? error.message : String(error),
    });
    return;
  }

  try {
    await patchProgress(jobId, owner, { total: totalSteps });

    const errors: string[] = [];
    let totalAdded = 0;
    let done = 0;
    for (const entry of work) {
      const items: CollectedItem[] = [];
      for (const source of entry.sources) {
        if (scope.executionTarget === "hosted" && (await stopHostedJob(jobId, owner))) return;
        try {
          const result =
            source === "gnews"
              ? await collectGnews(entry.keyword, scope.maxAgeDays)
              : source === "web"
                ? await collectWeb(entry.keyword, scope.maxAgeDays)
                : source === "google_trends"
                  ? await collectGoogleTrends(entry.keyword)
                  : source === "wikipedia"
                    ? await collectWikipedia(entry.keyword)
                    : await collectYoutube(entry.keyword, scope.maxAgeDays);
          items.push(...result.items);
          errors.push(...result.errors);
        } catch (error) {
          errors.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
        }
        done++;
        await patchProgress(jobId, owner, { progress: done });
      }

      if (scope.executionTarget === "hosted" && (await stopHostedJob(jobId, owner))) return;
      const merged = await mergeItems(items, entry.keyword, workspaceId, ownerId);
      totalAdded += merged.added;
      errors.push(...merged.errors);
    }

    // Hand any Playwright sources back to the external worker: shrink the payload to just
    // those and return the job to `queued` so the Node worker claims it as before.
    if (workerSources.length && scope.executionTarget !== "hosted") {
      await patchOwnedJob(jobId, owner, {
        status: "queued",
        payload: scope.profileId
          ? {
              profile_id: scope.profileId,
              sources: workerSources,
              max_age_days: scope.maxAgeDays,
            }
          : { q, sources: workerSources, max_age_days: scope.maxAgeDays },
        progress: 0,
        total: workerSources.length,
        started_at: null,
        lease_owner: null,
        lease_until: null,
        error: errors.length ? errors.join(" · ").slice(0, 500) : null,
      });
      return;
    }

    // A collect that wrote nothing but hit errors is a failure, not a success: the polling
    // toast keys off status, so leaving it "done" would report a phantom success.
    const failed = totalAdded === 0 && errors.length > 0;
    await patchOwnedJob(jobId, owner, {
      status: failed ? "error" : "done",
      finished_at: nowIso(),
      progress: totalSteps,
      total: totalSteps,
      lease_owner: null,
      lease_until: null,
      error: errors.length ? errors.join(" · ").slice(0, 500) : null,
    });
  } catch (error) {
    // Never leave the job running: a thrown collect or write is a terminal failure.
    const message = error instanceof Error ? error.message : String(error);
    try {
      await patchOwnedJob(jobId, owner, {
        status: "error",
        finished_at: nowIso(),
        error: message.slice(0, 500),
        lease_owner: null,
        lease_until: null,
      });
    } catch {
      // Lease lost (the worker recovered the row): the new owner handles the outcome.
    }
  }
}
