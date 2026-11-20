import "server-only";

import { type AgentStore, createAgentAuth } from "./auth";
import { type CompletionStore, completeAttempt } from "./completion";
import { machineError, machineJson } from "./http";

export type MachineRequest = {
  headers: { get: (name: string) => string | null };
  json: () => Promise<unknown>;
};

export type MachineDeps = {
  authStore: AgentStore;
  completionStore: CompletionStore;
  jobs: Array<Record<string, unknown>>;
  now: () => number;
  leaseMs?: number;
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
    const job = deps.jobs.find(
      (row) =>
        row.execution_target === "device" &&
        row.status === "queued" &&
        row.device_id === identity.scope.deviceId &&
        row.requested_by === identity.scope.userId &&
        row.workspace_id === identity.scope.workspaceId,
    );
    if (!job) return machineJson(204, {});
    job.status = "running";
    job.attempt_id = `a${deps.now()}`;
    job.lease_until = new Date(deps.now() + leaseMs).toISOString();
    job.lease_owner = identity.scope.deviceId;
    return machineJson(200, { job });
  }

  async function renew(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as { attemptId?: string };
    const job = deps.jobs.find(
      (row) =>
        row.device_id === identity.scope.deviceId &&
        row.status === "running" &&
        row.attempt_id === body.attemptId,
    );
    if (
      !job ||
      (typeof job.lease_until === "string" && deps.now() >= Date.parse(job.lease_until))
    ) {
      return machineError(409, "attempt_conflict");
    }
    job.lease_until = new Date(deps.now() + leaseMs).toISOString();
    return machineJson(200, { leaseUntil: job.lease_until });
  }

  async function complete(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await completeAttempt(
      deps.completionStore,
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
