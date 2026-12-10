import { runFusionQuery, validateFusionChatPayload } from "@/lib/workspace-rag/fusion-router";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * `POST /api/workspace/fusion-chat` — unified Raily chat over Central RAG,
 * this workspace's private documents, or both (Fusion Router).
 *
 * Body: `{ message (1..1000), workspaceId?, lang?: "th"|"en", register?: "ka"|"khrap" }`.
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

  try {
    const result = await runFusionQuery(value.message, {
      workspaceId: workspaceId ?? undefined,
      hasWorkspaceContext: Boolean(workspaceId),
      ...(value.lang ? { lang: value.lang } : {}),
      ...(value.register ? { register: value.register } : {}),
    });
    return Response.json(
      {
        ok: result.ok,
        route: result.route,
        reply: result.reply,
        centralReceipt: result.centralReceipt,
        privateSources: result.privateSources,
        latencyMs: result.latencyMs,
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
