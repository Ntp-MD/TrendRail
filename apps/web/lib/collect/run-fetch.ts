import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

import { mergeItems } from "./merge";
import { type CollectedItem, collectGnews, collectYoutube } from "./sources";

/**
 * Inline Search Now runner for the stdlib channels, executed via Next `after()` on Vercel.
 *
 * The job is created `queued` and the user is redirected immediately (Model B). This then
 * runs after the response: it collects the stdlib sources (YouTube, GNews) inline, writes
 * items, and updates the job status so the existing `?job=<id>` polling sees
 * queued -> running -> done.
 *
 * Playwright sources (tiktok/fbads/ttads) cannot run here — no browser in a serverless
 * function. If any were selected they are written back into the payload and the job is
 * returned to `queued`, so the external Node worker picks them up exactly as before.
 */

/** Channels the Vercel inline collector can run (stdlib fetch + parse, no browser). */
const INLINE_SOURCES = new Set(["youtube", "gnews"]);

export type InlineFetchScope = {
  jobId: number;
  q: string;
  sources: string[];
  maxAgeDays: number;
  workspaceId: string | null;
  ownerId: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

async function patchJob(jobId: number, body: Record<string, unknown>): Promise<void> {
  await supabaseAdmin().from("jobs").update(body).eq("id", jobId);
}

/**
 * Run the inline portion of a fetch job. Never throws: any failure is recorded on the
 * job so the polling UI shows it rather than hanging.
 */
export async function runInlineFetch(scope: InlineFetchScope): Promise<void> {
  const { jobId, q, workspaceId, ownerId } = scope;
  const selected = scope.sources.length ? scope.sources : ["youtube"];
  const inlineSources = selected.filter((source) => INLINE_SOURCES.has(source));
  const workerSources = selected.filter((source) => !INLINE_SOURCES.has(source));

  // Pure-Playwright selection: nothing to do inline; the external worker owns this job.
  if (!inlineSources.length) return;

  await patchJob(jobId, {
    status: "running",
    started_at: nowIso(),
    progress: 0,
    total: inlineSources.length,
    error: null,
  });

  const items: CollectedItem[] = [];
  const errors: string[] = [];
  let done = 0;
  for (const source of inlineSources) {
    try {
      const result =
        source === "gnews"
          ? await collectGnews(q, scope.maxAgeDays)
          : await collectYoutube(q, scope.maxAgeDays);
      items.push(...result.items);
      errors.push(...result.errors);
    } catch (error) {
      errors.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
    }
    done++;
    await patchJob(jobId, { progress: done, total: inlineSources.length });
  }

  const merged = await mergeItems(items, q, workspaceId, ownerId);
  errors.push(...merged.errors);

  // Hand any Playwright sources back to the external worker: shrink the payload to just
  // those and return the job to `queued` so the Node worker claims it as before.
  if (workerSources.length) {
    await patchJob(jobId, {
      status: "queued",
      payload: { q, sources: workerSources, max_age_days: scope.maxAgeDays },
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
  const failed = merged.added === 0 && errors.length > 0;
  await patchJob(jobId, {
    status: failed ? "error" : "done",
    finished_at: nowIso(),
    progress: inlineSources.length,
    total: inlineSources.length,
    lease_owner: null,
    lease_until: null,
    error: errors.length ? errors.join(" · ").slice(0, 500) : null,
  });
}
