import "server-only";

import { type CompletionRequest, type CompletionResult, digestOf } from "./completion";

type CompletionRow = {
  accepted?: number;
  receipt_id?: string;
  replay?: boolean;
  conflict?: boolean;
};

type Client = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    // `agent_complete_job` is declared `returns table (...)`, so PostgREST answers with a
    // one-row array. Accept the bare object too so a scalar-returning override cannot break it.
    data: CompletionRow | CompletionRow[] | null;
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
    const row = (Array.isArray(data) ? data[0] : data) as CompletionRow | null | undefined;
    if (!row) return { ok: false, reason: "completion_unavailable" };
    if (row.conflict) return { ok: false, reason: "conflict" };
    return {
      ok: true,
      receiptId: String(row.receipt_id ?? request.receiptId),
      inserted: Number(row.accepted ?? 0),
      replay: Boolean(row.replay),
    };
  };
}
