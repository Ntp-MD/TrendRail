import "server-only";

import { type AgentStore, createAgentAuth } from "./auth";
import type { CompletionRequest, CompletionResult } from "./completion";
import { machineError, machineJson } from "./http";
import type { JobStore } from "./job-store";

export type MachineRequest = {
  headers: { get: (name: string) => string | null };
  json: () => Promise<unknown>;
};

export type MachineDeps = {
  authStore: AgentStore;
  complete?: (request: CompletionRequest, now: number) => Promise<CompletionResult>;
  jobs: Array<Record<string, unknown>>;
  now: () => number;
  leaseMs?: number;
  jobStore?: JobStore;
};

/** Pure device endpoints. Identity comes from the token, never from the request body. */
export function createMachineHandlers(deps: MachineDeps) {
  const auth = createAgentAuth(deps.authStore);
  const leaseMs = deps.leaseMs ?? 120_000;

  async function identify(request: MachineRequest) {
    const token = request.headers.get("authorization") ?? "";
    try {
      return { ok: true as const, scope: await auth.verifyToken(token) };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      return {
        ok: false as const,
        response: machineError(message.includes("revoked") ? 403 : 401, "invalid_device"),
      };
    }
  }

  async function heartbeat(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    return machineJson(200, { ok: true, at: deps.now() });
  }

  async function claim(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const scope = {
      deviceId: identity.scope.deviceId,
      userId: identity.scope.userId,
      workspaceId: identity.scope.workspaceId,
    };
    const job = deps.jobStore
      ? await deps.jobStore.findQueued(scope)
      : deps.jobs.find(
          (row) =>
            row.execution_target === "device" &&
            row.status === "queued" &&
            row.device_id === scope.deviceId &&
            row.requested_by === scope.userId &&
            row.workspace_id === scope.workspaceId,
        );
    if (!job) return machineJson(204, {});
    const attemptId = `a${deps.now()}`;
    const leaseUntil = new Date(deps.now() + leaseMs).toISOString();
    if (deps.jobStore) {
      try {
        const claimed = await deps.jobStore.claim(Number(job.id), scope, attemptId, leaseUntil);
        return machineJson(200, { job: claimed });
      } catch {
        return machineError(409, "claim_conflict");
      }
    }
    job.status = "running";
    job.attempt_id = attemptId;
    job.lease_until = leaseUntil;
    job.lease_owner = scope.deviceId;
    return machineJson(200, { job });
  }

  async function renew(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as { attemptId?: string };
    const scope = {
      deviceId: identity.scope.deviceId,
      userId: identity.scope.userId,
      workspaceId: identity.scope.workspaceId,
    };
    const job = deps.jobStore
      ? await deps.jobStore.findRunning(scope, String(body.attemptId ?? ""))
      : deps.jobs.find(
          (row) =>
            row.device_id === scope.deviceId &&
            row.status === "running" &&
            row.attempt_id === body.attemptId,
        );
    if (
      !job ||
      (typeof job.lease_until === "string" && deps.now() >= Date.parse(job.lease_until))
    ) {
      return machineError(409, "attempt_conflict");
    }
    const leaseUntil = new Date(deps.now() + leaseMs).toISOString();
    if (deps.jobStore) {
      try {
        const renewed = await deps.jobStore.renew(
          Number(job.id),
          scope,
          String(body.attemptId ?? ""),
          leaseUntil,
        );
        return machineJson(200, { leaseUntil: renewed.lease_until });
      } catch {
        return machineError(409, "attempt_conflict");
      }
    }
    job.lease_until = leaseUntil;
    return machineJson(200, { leaseUntil: job.lease_until });
  }

  async function complete(request: MachineRequest) {
    if (!deps.complete) return machineError(503, "completion_store_not_ready");
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await deps.complete(
      {
        jobId: Number(body.jobId),
        attemptId: String(body.attemptId ?? ""),
        deviceId: identity.scope.deviceId,
        receiptId: String(body.receiptId ?? ""),
        items: Array.isArray(body.items)
          ? (body.items as Array<{ url: string; title: string }>)
          : [],
      },
      deps.now(),
    );
    if (!result.ok) return machineError(409, result.reason);
    return machineJson(200, result);
  }

  return { heartbeat, claim, renew, complete };
}
