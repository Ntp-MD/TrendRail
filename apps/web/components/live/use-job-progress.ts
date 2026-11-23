"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type FeedbackJob, isTerminal } from "@/lib/job-feedback";
import { type QueueActivity, useUpdateQueueActivity } from "./queue-activity";

const RUNNING_POLL_MS = 2_500;
const QUEUED_POLL_MS = 10_000;
const DISCOVERY_IDLE_MS = 30_000;
const MAX_BACKOFF_MS = 60_000;
const REQUEST_DEADLINE_MS = 15_000;

type JobSnapshot = {
  job: FeedbackJob | null;
  worker?: { online: boolean | null };
  activity?: QueueActivity | null;
};

class AuthBlockedError extends Error {}

async function readJob(url: string, signal: AbortSignal): Promise<JobSnapshot> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 401 || response.status === 403 || response.redirected) {
    throw new AuthBlockedError();
  }
  if (!response.ok) throw new Error(`Jobs request failed with status ${response.status}`);
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new AuthBlockedError();
  }
  return (await response.json()) as JobSnapshot;
}

/** Discover an active job, then track that id through to its terminal state. */
export function useJobProgress() {
  const router = useRouter();
  const updateActivity = useUpdateQueueActivity();
  const requested = Number(useSearchParams().get("job"));
  const paramId = Number.isSafeInteger(requested) && requested > 0 ? requested : null;
  const [snapshot, setSnapshot] = useState<JobSnapshot>({ job: null });
  const [completedJob, setCompletedJob] = useState<FeedbackJob | null>(null);
  const [authBlocked, setAuthBlocked] = useState(false);
  const finished = useRef(new Set<number>());

  useEffect(() => {
    if (authBlocked) return;

    let target = paramId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | null = null;
    let backoff = 0;
    let disposed = false;

    function schedule(delay: number) {
      clearTimeout(timer);
      timer = setTimeout(() => void poll(), delay);
    }

    async function poll() {
      if (disposed || request || document.hidden || !navigator.onLine) return;
      clearTimeout(timer);
      request = new AbortController();
      const controller = request;
      const deadline = setTimeout(() => controller.abort(), REQUEST_DEADLINE_MS);
      try {
        const data = await readJob(
          target ? `/api/jobs/${target}` : "/api/jobs/active",
          controller.signal,
        );
        if (disposed) return;
        updateActivity(data.activity ?? null);
        backoff = 0;
        const job = data.job;
        if (!job) {
          setSnapshot({ job: null });
          if (target) cleanJobParam(target);
          const restartDiscovery = target !== null;
          target = null;
          schedule(restartDiscovery ? 0 : DISCOVERY_IDLE_MS);
          return;
        }
        if (isTerminal(job.status)) {
          setSnapshot({ job: null });
          cleanJobParam(job.id);
          if (!finished.current.has(job.id)) {
            finished.current.add(job.id);
            setCompletedJob(job);
            router.refresh();
          }
          target = null;
          schedule(0);
          return;
        }

        setSnapshot(data);
        if (target === null) {
          // The discovery endpoint omits worker status. Read the selected job immediately.
          target = job.id;
          schedule(0);
          return;
        }
        schedule(job.status === "queued" ? QUEUED_POLL_MS : RUNNING_POLL_MS);
      } catch (error) {
        if (disposed) return;
        if (error instanceof AuthBlockedError) {
          updateActivity(null);
          setSnapshot({ job: null });
          setCompletedJob(null);
          setAuthBlocked(true);
          return;
        }
        backoff = backoff ? Math.min(backoff * 2, MAX_BACKOFF_MS) : 5_000;
        schedule(backoff);
      } finally {
        clearTimeout(deadline);
        request = null;
      }
    }

    void poll();
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      disposed = true;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
    };
  }, [paramId, authBlocked, router, updateActivity]);

  return {
    job: paramId !== null && snapshot.job?.id !== paramId ? null : snapshot.job,
    workerOnline: snapshot.worker?.online ?? null,
    pending: paramId !== null && snapshot.job?.id !== paramId,
    completedJob,
    authBlocked,
    retry: () => setAuthBlocked(false),
  };
}

function cleanJobParam(id: number) {
  const current = new URLSearchParams(window.location.search);
  if (Number(current.get("job")) !== id) return;
  current.delete("job");
  const query = current.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}
