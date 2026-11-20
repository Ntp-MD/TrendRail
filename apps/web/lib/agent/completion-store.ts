import "server-only";

import { type CompletionRequest, type CompletionResult, digestOf } from "./completion";

type Client = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: {
      accepted?: number;
      receipt_id?: string;
      replay?: boolean;
      conflict?: boolean;
    } | null;
    error: unknown;
  }>;
};

/** Durable completion through one atomic Postgres RPC. No process-memory receipts. */
export function createDurableComplete(client: Client) {
  return async function complete(
    request: CompletionRequest,
    now: number,
  ): Promise<CompletionResult> {
    const { data, error } = await client.rpc("agent_complete_job", {
      p_job_id: request.jobId,
      p_device: request.deviceId,
      p_attempt: request.attemptId,
      p_receipt: request.receiptId,
      p_digest: digestOf(request),
      p_items: request.items,
      p_now: new Date(now).toISOString(),
    });
    if (error) return { ok: false, reason: "completion_unavailable" };
    if (!data) return { ok: false, reason: "completion_unavailable" };
    if (data.conflict) return { ok: false, reason: "conflict" };
    return {
      ok: true,
      receiptId: String(data.receipt_id ?? request.receiptId),
      inserted: Number(data.accepted ?? 0),
      replay: Boolean(data.replay),
    };
  };
}
