import "server-only";

export type JobScope = { deviceId: string; userId: string; workspaceId: string };
export type JobRow = Record<string, unknown> & { id: number };

export type JobStore = {
  findQueued: (scope: JobScope) => Promise<JobRow | null>;
  findRunning: (scope: JobScope, attemptId: string) => Promise<JobRow | null>;
  /** Attempt lookup for completion: a committed attempt is `done`, and its replay must still work. */
  findAttempt: (scope: JobScope, attemptId: string) => Promise<JobRow | null>;
  claim: (jobId: number, scope: JobScope, attemptId: string, leaseUntil: string) => Promise<JobRow>;
  renew: (
    jobId: number,
    scope: JobScope,
    attemptId: string,
    leaseUntil: string,
    progress?: number,
  ) => Promise<JobRow>;
};

type Chain = {
  eq: (column: string, value: unknown) => Chain;
  in: (column: string, values: unknown[]) => Chain;
  order: (column: string, options?: { ascending?: boolean }) => Chain;
  limit: (count: number) => Chain;
  select: () => Chain;
  maybeSingle: () => PromiseLike<{ data: JobRow | null; error: unknown }>;
};

type Client = {
  from: (table: string) => {
    select: (columns: string) => Chain;
    update: (body: Record<string, unknown>) => Chain;
  };
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: JobRow | null; error: unknown }>;
};

/** Device-scoped job access. Never uses a broad job query or the legacy owner predicates. */
export function createSupabaseJobStore(client: Client): JobStore {
  const scoped = (chain: Chain, scope: JobScope): Chain =>
    chain
      .eq("execution_target", "device")
      .eq("device_id", scope.deviceId)
      .eq("requested_by", scope.userId)
      .eq("workspace_id", scope.workspaceId);

  return {
    async findQueued(scope) {
      const { data, error } = await scoped(
        client.from("jobs").select("*").eq("status", "queued"),
        scope,
      )
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error("device job read failed");
      return data;
    },
    async findRunning(scope, attemptId) {
      const { data, error } = await scoped(
        client.from("jobs").select("*").eq("status", "running").eq("attempt_id", attemptId),
        scope,
      ).maybeSingle();
      if (error) throw new Error("device job read failed");
      return data;
    },
    async findAttempt(scope, attemptId) {
      const { data, error } = await scoped(
        client
          .from("jobs")
          .select("*")
          .in("status", ["running", "done"])
          .eq("attempt_id", attemptId),
        scope,
      ).maybeSingle();
      if (error) throw new Error("device job read failed");
      return data;
    },
    async claim(jobId, scope, attemptId, leaseUntil) {
      const { data, error } = await client.rpc("agent_claim_job", {
        p_device: scope.deviceId,
        p_user: scope.userId,
        p_workspace: scope.workspaceId,
        p_attempt: attemptId,
        p_lease_until: leaseUntil,
        p_job_id: jobId,
      });
      if (error || !data) throw new Error("device job claim failed");
      return data;
    },
    async renew(jobId, scope, attemptId, leaseUntil, progress) {
      const patch: Record<string, unknown> = { lease_until: leaseUntil };
      if (typeof progress === "number" && Number.isFinite(progress)) {
        patch.progress = Math.max(0, Math.trunc(progress));
      }
      const { data, error } = await scoped(
        client
          .from("jobs")
          .update(patch)
          .eq("id", jobId)
          .eq("attempt_id", attemptId)
          .eq("status", "running")
          .eq("lease_owner", scope.deviceId),
        scope,
      )
        .select()
        .maybeSingle();
      if (error || !data) throw new Error("device job renew failed");
      return data;
    },
  };
}
