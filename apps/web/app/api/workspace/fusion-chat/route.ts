import {
  completeFusionQueryStream,
  type PreparedFusionQuery,
  prepareFusionQuery,
  runFusionQuery,
  validateFusionChatPayload,
} from "@/lib/workspace-rag/fusion-router";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * `POST /api/workspace/fusion-chat` — unified Raily chat over Central RAG,
 * this workspace's private documents, or both (Fusion Router).
 *
 * Body: `{ message (1..1000), workspaceId?, lang?: "th"|"en", register?: "ka"|"khrap", reasoningEffort?: "low"|"high", history?: Array<{ role: "user" | "assistant"; content: string }> }`.
 * The caller's active workspace (from membership) is the only workspace ever
 * queried privately; an explicit `workspaceId` must match it or the request
 * is rejected with 403. With no active workspace the router falls back to
 * Central-only answers. Returns `{ ok, route, reply, centralReceipt,
 * privateSources, latencyMs }`; Central citations are verified HTTPS URLs
 * only and private citations carry the exact document `source_name`.
 */
export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { ok: false, code: "invalid_request", message: "Request body must be valid JSON." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const checked = validateFusionChatPayload(payload);
  if (!checked.ok) {
    return Response.json(
      { ok: false, code: checked.code, message: checked.message },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const value = checked.value;

  let workspaceId: string | null = null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    workspaceId = null;
  }
  const requestedWorkspaceId = cleanString(value.workspaceId);
  if (requestedWorkspaceId && workspaceId && requestedWorkspaceId !== workspaceId) {
    return Response.json(
      { ok: false, code: "workspace_scope_mismatch" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (requestedWorkspaceId && !workspaceId) {
    return Response.json(
      { ok: false, code: "workspace_scope_mismatch" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const wantsEventStream = (request.headers.get("accept") ?? "").includes("text/event-stream");
  if (wantsEventStream) {
    // Retrieval runs before the SSE response is created, so a retrieval
    // failure can still be reported as plain JSON 503. Validation and
    // workspace-scope failures above already returned JSON 400/403.
    let prepared: PreparedFusionQuery;
    try {
      prepared = await prepareFusionQuery(value.message, {
        workspaceId: workspaceId ?? undefined,
        hasWorkspaceContext: Boolean(workspaceId),
        ...(value.lang ? { lang: value.lang } : {}),
        ...(value.register ? { register: value.register } : {}),
        ...(value.reasoningEffort ? { reasoningEffort: value.reasoningEffort } : {}),
        ...(value.history !== undefined ? { history: value.history } : {}),
      });
    } catch {
      return Response.json(
        { ok: false, code: "fusion_unavailable" },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown): void => {
          try {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          } catch {
            // Client disconnected (Stop) — the stream is already closed.
          }
        };
        try {
          const result = await completeFusionQueryStream(
            prepared,
            {
              workspaceId: workspaceId ?? undefined,
              hasWorkspaceContext: Boolean(workspaceId),
              ...(value.lang ? { lang: value.lang } : {}),
              ...(value.register ? { register: value.register } : {}),
              ...(value.reasoningEffort ? { reasoningEffort: value.reasoningEffort } : {}),
              ...(value.history !== undefined ? { history: value.history } : {}),
            },
            {
              signal: request.signal,
              onMeta: (meta) => send("meta", meta),
              onDelta: (text) => send("delta", { text }),
            },
          );
          send("done", {
            ok: result.ok,
            route: result.route,
            reply: result.reply,
            centralReceipt: result.centralReceipt,
            privateSources: result.privateSources,
            latencyMs: result.latencyMs,
            ...(result.model ? { model: result.model } : {}),
            ...(result.provider ? { provider: result.provider } : {}),
            ...(result.reasoningEffort ? { reasoningEffort: result.reasoningEffort } : {}),
          });
        } catch {
          send("done", {
            ok: true,
            route: prepared.route,
            reply: prepared.deterministicReply,
            centralReceipt: prepared.centralReceipt,
            privateSources: prepared.privateSources,
            latencyMs: Math.max(0, Date.now() - prepared.startedAt),
          });
        }
        try {
          controller.close();
        } catch {
          // Already closed by a disconnect.
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  try {
    const result = await runFusionQuery(value.message, {
      workspaceId: workspaceId ?? undefined,
      hasWorkspaceContext: Boolean(workspaceId),
      ...(value.lang ? { lang: value.lang } : {}),
      ...(value.register ? { register: value.register } : {}),
      ...(value.reasoningEffort ? { reasoningEffort: value.reasoningEffort } : {}),
      ...(value.history !== undefined ? { history: value.history } : {}),
    });
    return Response.json(
      {
        ok: result.ok,
        route: result.route,
        reply: result.reply,
        centralReceipt: result.centralReceipt,
        privateSources: result.privateSources,
        latencyMs: result.latencyMs,
        ...(result.model ? { model: result.model } : {}),
        ...(result.provider ? { provider: result.provider } : {}),
        ...(result.reasoningEffort ? { reasoningEffort: result.reasoningEffort } : {}),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return Response.json(
      { ok: false, code: "fusion_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
