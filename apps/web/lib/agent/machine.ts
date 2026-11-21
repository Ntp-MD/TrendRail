import "server-only";

import spec from "../../../../backend/device_agent/protocol.json";
import { type AgentStore, createAgentAuth } from "./auth";
import {
  type CompletionItem,
  type CompletionRequest,
  type CompletionResult,
  completionBodyBytes,
  normalizeCompletionItems,
  normalizeReceiptId,
} from "./completion";
import { machineError, machineJson } from "./http";
import type { JobRow, JobScope, JobStore } from "./job-store";
import { isSourceState, isSupportedAgentSource, sourceReasonCode } from "./source-state";

export type MachineRequest = {
  headers: { get: (name: string) => string | null };
  json: () => Promise<unknown>;
};

export type MachineDeps = {
  authStore: AgentStore;
  complete?: (request: CompletionRequest, now: number) => Promise<CompletionResult>;
  now: () => number;
  leaseMs?: number;
  jobStore: JobStore;
};

type JobPayload = {
  q?: unknown;
  source?: unknown;
  sources?: unknown;
  mode?: unknown;
  max_age_days?: unknown;
};

function payloadOf(job: JobRow): JobPayload {
  const payload = job.payload;
  return payload && typeof payload === "object" ? (payload as JobPayload) : {};
}

export function payloadSource(job: JobRow): string {
  const payload = payloadOf(job);
  if (typeof payload.source === "string" && payload.source) return payload.source;
  if (Array.isArray(payload.sources) && typeof payload.sources[0] === "string") {
    return payload.sources[0];
  }
  return "";
}

/** Bounded claim envelope: typed collection instruction only, never scripts or URLs. */
export function claimEnvelope(job: JobRow) {
  const payload = payloadOf(job);
  return {
    protocolVersion: spec.protocol_version,
    jobId: Number(job.id),
    attemptId: String(job.attempt_id ?? ""),
    leaseUntil: String(job.lease_until ?? ""),
    source: payloadSource(job),
    keyword: typeof payload.q === "string" ? payload.q.slice(0, spec.limits.max_keyword_chars) : "",
    mode: payload.mode === "session" ? "session" : "public",
    maxAgeDays: Number(payload.max_age_days) || 0,
    maxRecords: spec.limits.max_records,
    deadlineSeconds: spec.limits.collection_deadline_seconds,
  };
}

/** Pure device endpoints. Identity comes from the token, never from the request body. */
export function createMachineHandlers(deps: MachineDeps) {
  const auth = createAgentAuth(deps.authStore, deps.now);
  const leaseMs = deps.leaseMs ?? spec.limits.claim_lease_seconds * 1000;

  function scopeOf(scope: { deviceId: string; userId: string; workspaceId: string }): JobScope {
    return { deviceId: scope.deviceId, userId: scope.userId, workspaceId: scope.workspaceId };
  }

  async function identify(request: MachineRequest) {
    const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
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
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const appVersion = typeof body.appVersion === "string" ? body.appVersion.slice(0, 32) : "";
    const capabilities =
      body.capabilities && typeof body.capabilities === "object"
        ? (body.capabilities as Record<string, unknown>)
        : {};
    const device = await deps.authStore.heartbeat(
      identity.scope.deviceId,
      deps.now(),
      appVersion,
      capabilities,
    );
    if (!device || device.revoked) return machineError(403, "device_revoked");
    return machineJson(200, {
      ok: true,
      at: deps.now(),
      paused: device.paused,
      protocolVersion: spec.protocol_version,
    });
  }

  async function claim(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const scope = scopeOf(identity.scope);
    const device = await deps.authStore.getDevice(scope.deviceId);
    if (!device) return machineError(403, "device_revoked");
    if (device.revoked) return machineError(403, "device_revoked");
    if (device.paused) return machineJson(204, {});

    // The device owns recovery of its own expired attempts: nobody else may touch a
    // device job, so a crashed or slept agent must be able to requeue its own lease.
    try {
      await deps.jobStore.recoverExpired(scope, spec.limits.max_attempts);
    } catch {
      return machineError(503, "recovery_unavailable");
    }

    const queued = await deps.jobStore.findQueued(scope);
    if (!queued) return machineJson(204, {});
    const source = payloadSource(queued);
    if (!isSupportedAgentSource(source)) return machineError(422, "unsupported_source");

    const attemptId = `a${deps.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const leaseUntil = new Date(deps.now() + leaseMs).toISOString();
    try {
      const claimed = await deps.jobStore.claim(Number(queued.id), scope, attemptId, leaseUntil);
      return machineJson(200, { job: claimEnvelope(claimed) });
    } catch {
      return machineError(409, "claim_conflict");
    }
  }

  async function renew(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const jobId = Number(body.jobId);
    const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
    if (!Number.isFinite(jobId) || !attemptId) return machineError(422, "invalid_request");
    const progress = Number(body.progress);
    const scope = scopeOf(identity.scope);

    const running = await deps.jobStore.findRunning(scope, attemptId);
    if (!running || Number(running.id) !== jobId) return machineError(409, "attempt_conflict");
    const currentLease =
      typeof running.lease_until === "string" ? Date.parse(running.lease_until) : 0;
    if (!currentLease || deps.now() >= currentLease) return machineError(409, "attempt_conflict");

    const leaseUntil = new Date(deps.now() + leaseMs).toISOString();
    try {
      const renewed = await deps.jobStore.renew(
        jobId,
        scope,
        attemptId,
        leaseUntil,
        Number.isFinite(progress) ? progress : undefined,
      );
      return machineJson(200, {
        leaseUntil: renewed.lease_until,
        cancelRequested: Boolean(renewed.cancel_requested),
      });
    } catch {
      return machineError(409, "attempt_conflict");
    }
  }

  async function complete(request: MachineRequest) {
    if (!deps.complete) return machineError(503, "completion_store_not_ready");
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const jobId = Number(body.jobId);
    const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
    const receiptId = normalizeReceiptId(body.receiptId);
    if (!Number.isFinite(jobId) || !attemptId || !receiptId) {
      return machineError(422, "invalid_item");
    }
    if (completionBodyBytes(body.items) > spec.limits.completion_body_bytes) {
      return machineError(413, "payload_too_large");
    }

    const scope = scopeOf(identity.scope);
    const attempt = await deps.jobStore.findAttempt(scope, attemptId);
    if (!attempt || Number(attempt.id) !== jobId) return machineError(409, "attempt_conflict");
    const normalized = normalizeCompletionItems(payloadSource(attempt), body.items);
    if (!normalized.ok) {
      return machineError(
        normalized.reason === "unsupported_source" ? 409 : 422,
        normalized.reason,
      );
    }

    const result = await deps.complete(
      {
        jobId,
        attemptId,
        deviceId: scope.deviceId,
        receiptId,
        source: payloadSource(attempt),
        items: normalized.items as CompletionItem[],
      },
      deps.now(),
    );
    if (!result.ok) return machineError(409, result.reason);
    return machineJson(200, result);
  }

  /** Device-reported source readiness. Only known sources and vocabulary are stored. */
  async function sourceReady(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const source = typeof body.source === "string" ? body.source : "";
    const state = typeof body.state === "string" ? body.state : "";
    if (!isSupportedAgentSource(source)) return machineError(422, "unsupported_source");
    if (!isSourceState(state)) return machineError(422, "invalid_source_state");
    const stored = await deps.authStore.setSourceState(
      identity.scope.deviceId,
      source,
      state,
      sourceReasonCode(body.reasonCode),
      deps.now(),
    );
    if (!stored) return machineError(403, "device_revoked");
    return machineJson(200, { ok: true });
  }

  /** The agent stopped after a cancellation request; make the job terminal. */
  async function cancelAck(request: MachineRequest) {
    const identity = await identify(request);
    if (!identity.ok) return identity.response;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const jobId = Number(body.jobId);
    const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
    if (!Number.isFinite(jobId) || !attemptId) return machineError(422, "invalid_request");
    try {
      const acknowledged = await deps.jobStore.cancelAck(jobId, scopeOf(identity.scope), attemptId);
      if (!acknowledged) return machineError(409, "attempt_conflict");
      return machineJson(200, { ok: true });
    } catch {
      return machineError(409, "attempt_conflict");
    }
  }

  return { heartbeat, claim, renew, complete, sourceReady, cancelAck };
}
