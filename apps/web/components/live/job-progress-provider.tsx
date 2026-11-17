"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { type FeedbackJob, isTerminal } from "@/lib/job-feedback";

/**
 * One foreground-job poller shared by the shell chip and the in-page status line.
 * A valid `?job=` owns tracking; otherwise discovery finds the latest active job. All
 * consumers read one snapshot, so a running job is polled once, not once per consumer.
 * Retry here means re-reading status with GET only — never enqueue/requeue/restart.
 */

const RUNNING_POLL_MS = 2_500;
const QUEUED_POLL_MS = 10_000;
const DISCOVERY_IDLE_MS = 30_000;
const MAX_BACKOFF_MS = 60_000;
const REQUEST_DEADLINE_MS = 15_000;

export type JobWorker = { online: boolean; lastSeen: string | null };

export type JobProgressState = {
  /** The foreground job being tracked, or null when idle/finished. */
  job: FeedbackJob | null;
  worker: JobWorker;
  /** Job id the snapshot describes, so consumers never show a new job under an old id. */
  jobId: number | null;
  /** Auth-blocked latch: stop polling until a new verified context or an explicit Retry. */
  authBlocked: boolean;
  /** One deliberate GET probe that can clear the auth latch; a denial re-latches. */
  retry: () => void;
};

type TrackedState = Omit<JobProgressState, "retry">;

const INITIAL: TrackedState = {
  job: null,
  worker: { online: false, lastSeen: null },
  jobId: null,
  authBlocked: false,
};

const JobProgressContext = createContext<JobProgressState>({
  ...INITIAL,
  retry: () => {},
});

export function useJobProgress(): JobProgressState {
  return useContext(JobProgressContext);
}

type ApiState = { job: FeedbackJob | null; worker?: JobWorker };

class AuthBlockedError extends Error {}
class TransientError extends Error {}

/** Read one jobs endpoint with a deadline; classify non-JSON/auth responses for the latch. */
async function readJob(url: string, signal: AbortSignal): Promise<ApiState> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 401 || response.status === 403) throw new AuthBlockedError();
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    // A login redirect or error page is an auth boundary, not a pollable job state.
    throw new AuthBlockedError(`non-JSON jobs response`);
  }
  if (!response.ok) throw new TransientError(`jobs response ${response.status}`);
  return (await response.json()) as ApiState;
}

export function JobProgressProvider({
  accountKey,
  children,
}: {
  /** Verified account + workspace + variant scope. The parent passes it as the component
   * `key`, so a change remounts the provider and resets the poller; it is not read here. */
  accountKey: string;
  children: ReactNode;
}) {
  void accountKey;
  const search = useSearchParams();
  const router = useRouter();
  const paramJob = search.get("job");
  const paramId = Number(paramJob || 0) || null;

  const [state, setState] = useState<TrackedState>({ ...INITIAL, jobId: paramId });
  const [authBlocked, setAuthBlocked] = useState(false);

  // Terminal guard + URL cleanup + completion refresh, once per job.
  const terminalGuard = useRef<Set<number>>(new Set());
  const cleanedRef = useRef<number | null>(null);
  const refreshedRef = useRef<number | null>(null);

  // Explicit Retry clears the auth latch; the tracker effect re-runs and issues one GET.
  const retry = useCallback(() => setAuthBlocked(false), []);

  useEffect(() => {
    if (authBlocked) return;

    // A URL-selected id that went missing is parked so discovery cannot immediately re-select it.
    const parked = new Set<number>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;
    let inFlight = false;
    let backoff = 0;
    let disposed = false;

    function clearTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function schedule(delay: number) {
      clearTimer();
      if (disposed) return;
      timer = setTimeout(() => {
        timer = null;
        void poll();
      }, delay);
    }

    async function poll() {
      if (disposed || inFlight) return;
      // Gate order: disposed → auth-blocked → visibility/online → parked cleanup → timer.
      if (authBlocked) return;
      if (typeof document !== "undefined" && document.hidden) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (paramId && parked.has(paramId)) {
        schedule(DISCOVERY_IDLE_MS);
        return;
      }

      const target = paramId;
      const url = target ? `/api/jobs/${target}` : "/api/jobs/active";
      controller = new AbortController();
      const deadline = setTimeout(() => controller?.abort(), REQUEST_DEADLINE_MS);
      inFlight = true;
      try {
        const data = await readJob(url, controller.signal);
        if (disposed) return;
        backoff = 0;
        const job = data.job ?? null;
        const worker = data.worker ?? { online: false, lastSeen: null };

        if (target) {
          if (job) {
            parked.delete(job.id);
            setState({
              job,
              worker,
              jobId: job.id,
              authBlocked: false,
            });
            if (isTerminal(job.status)) {
              finish(job.id);
              return;
            }
            schedule(job.status === "queued" ? QUEUED_POLL_MS : RUNNING_POLL_MS);
            return;
          }
          // Missing foreground job: clean the URL once, park the id, then resume discovery.
          if (cleanedRef.current !== target) {
            cleanedRef.current = target;
            cleanJobParam(String(target));
          }
          parked.add(target);
          setState((prev) => (prev.jobId === target ? { ...prev, job: null } : prev));
          schedule(DISCOVERY_IDLE_MS);
          return;
        }

        // Discovery: find the latest active job. `/active` with no job is an empty queue,
        // not a missing foreground job, so it never triggers URL cleanup.
        if (job && !parked.has(job.id)) {
          setState({ job, worker, jobId: job.id, authBlocked: false });
          schedule(job.status === "queued" ? QUEUED_POLL_MS : RUNNING_POLL_MS);
          return;
        }
        schedule(DISCOVERY_IDLE_MS);
      } catch (error) {
        if (disposed) return;
        if (error instanceof AuthBlockedError) {
          setAuthBlocked(true);
          clearTimer();
          return;
        }
        // Transient (network/timeout/5xx/malformed): back off; a valid response resets it.
        backoff = backoff ? Math.min(backoff * 2, MAX_BACKOFF_MS) : 5_000;
        schedule(backoff);
      } finally {
        clearTimeout(deadline);
        inFlight = false;
        controller = null;
      }
    }

    function finish(id: number) {
      if (terminalGuard.current.has(id)) return;
      terminalGuard.current.add(id);
      setState((prev) => (prev.jobId === id ? { ...prev, job: null } : prev));
      // Native History API cleanup keeps pathname/filters/hash and adds no history entry;
      // one server-data refresh reloads the page and shared-layout counts together.
      cleanJobParam(String(id));
      if (refreshedRef.current !== id) {
        refreshedRef.current = id;
        // One server-data refresh after the native cleanup commits; the refresh reads the
        // just-cleaned URL and reloads the page + shared-layout counts together. Coalesces
        // duplicate terminal responses into a single refresh.
        router.refresh();
      }
      schedule(DISCOVERY_IDLE_MS);
    }

    void poll();

    function onWake() {
      if (!disposed && !inFlight && !authBlocked && !document.hidden && navigator.onLine) {
        void poll();
      }
    }
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onWake);

    return () => {
      disposed = true;
      clearTimer();
      controller?.abort();
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
    };
    // paramId re-runs the tracker when the URL selects a different job; authBlocked gates
    // the latch (retry clears it); account/workspace changes remount via the parent's key.
  }, [paramId, authBlocked, router]);

  const value = useMemo<JobProgressState>(
    () => ({ ...state, authBlocked, retry }),
    [state, authBlocked, retry],
  );

  return <JobProgressContext.Provider value={value}>{children}</JobProgressContext.Provider>;
}

/** Remove only the `job` query param, preserving pathname, other filters and the hash. */
function cleanJobParam(id: string) {
  if (typeof window === "undefined") return;
  const current = new URLSearchParams(window.location.search);
  if (current.get("job") !== id) return;
  current.delete("job");
  const query = current.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}
