/**
 * One job execution, separate from polling so tests can inject fetch and patch.
 * Cancellation is cooperative: the collector checks `jobs.cancel_requested` at
 * checkpoints and returns `{cancelled: true}`; the job is then terminal, never retried.
 */

export type JobLike = {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  workspace_id?: string | null;
};

export type RunnerDeps = {
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  patch: (id: number, body: Record<string, unknown>) => Promise<void>;
  api: string;
  maxAttempts: number;
};

type JobOutput = {
  added?: number;
  duplicates?: number;
  errors?: string[];
  cancelled?: boolean;
  counters?: { accepted?: number; written?: number };
};

function cancelledNote(out: JobOutput): string {
  const written = out.counters?.written ?? 0;
  return `cancelled; ${written} written; rerun is safe`.slice(0, 500);
}

/** Rows the collector reports as persisted: the collector counter wins over the fetch shape. */
function writtenCount(out: JobOutput): number {
  return out.counters?.written ?? out.added ?? 0;
}

export async function runJob(job: JobLike, attempts: number, deps: RunnerDeps): Promise<void> {
  const payload = job.payload ?? {};
  const scope = job.workspace_id ? { workspace_id: job.workspace_id } : {};
  const body = { ...payload, ...scope, job_id: job.id };
  try {
    const endpoint =
      job.kind === "refresh_views"
        ? "/api/refresh-stats"
        : job.kind === "fetch"
          ? "/api/fetch"
          : null;
    if (!endpoint) throw new Error(`unknown job kind: ${job.kind}`);
    const res = await deps.fetch(`${deps.api}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(job.workspace_id ? { "X-TrendRail-Workspace": job.workspace_id } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`fetch ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const out = (await res.json()) as JobOutput;
    if (out.cancelled) {
      await deps.patch(job.id, {
        status: "cancelled",
        finished_at: new Date().toISOString(),
        error: cancelledNote(out),
        lease_owner: null,
        lease_until: null,
      });
      return;
    }

    const errors = out.errors ?? [];
    // An HTTP 200 can still describe a failed collection: the Python fetch endpoint reports
    // per-source errors in the body. Writing nothing while reporting errors is a failure, so
    // retry (then fail) instead of flashing a success toast. Written rows plus errors stays
    // "done" with the error note, which the toast already surfaces as a warning.
    if (writtenCount(out) === 0 && errors.length > 0) {
      const message = errors.join(" · ").slice(0, 500);
      if (attempts < deps.maxAttempts) {
        await deps.patch(job.id, {
          status: "queued",
          started_at: null,
          error: message,
          lease_owner: null,
          lease_until: null,
        });
        return;
      }
      await deps.patch(job.id, {
        status: "error",
        finished_at: new Date().toISOString(),
        error: message,
        lease_owner: null,
        lease_until: null,
      });
      return;
    }

    await deps.patch(job.id, {
      status: "done",
      finished_at: new Date().toISOString(),
      progress: 1,
      total: 1,
      error: errors.length ? errors.join(" · ").slice(0, 500) : null,
      lease_owner: null,
      lease_until: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (attempts < deps.maxAttempts) {
      await deps.patch(job.id, {
        status: "queued",
        started_at: null,
        error: message.slice(0, 500),
        lease_owner: null,
        lease_until: null,
      });
      return;
    }
    await deps.patch(job.id, {
      status: "error",
      finished_at: new Date().toISOString(),
      error: message.slice(0, 500),
      lease_owner: null,
      lease_until: null,
    });
  }
}
