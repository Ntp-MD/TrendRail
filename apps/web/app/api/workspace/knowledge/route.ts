import { assertWritable } from "@/lib/variant";
import {
  ingestWorkspaceDocument,
  listWorkspaceDocuments,
  searchWorkspaceKnowledge,
  WORKSPACE_KNOWLEDGE_SOURCE_TYPES,
  type WorkspaceKnowledgeSourceType,
} from "@/lib/workspace-rag/store";
import { activeWorkspaceId, requireWorkspacePermission } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const MAX_BODY_TEXT_CHARS = 200_000;
const MAX_FILE_BASE64_CHARS = 8 * 1024 * 1024;

function jsonError(status: number, code: string): Response {
  return Response.json({ ok: false, code }, { status, headers: NO_STORE_HEADERS });
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isSourceType(value: unknown): value is WorkspaceKnowledgeSourceType {
  return (
    typeof value === "string" &&
    (WORKSPACE_KNOWLEDGE_SOURCE_TYPES as readonly string[]).includes(value)
  );
}

/**
 * Resolve the caller's active workspace (authenticated membership via
 * `activeWorkspaceId`). An explicit `workspaceId` in the request must match
 * it exactly — a mismatch is a hard 403, so one workspace can never list,
 * search, or ingest into another workspace's private knowledge.
 */
async function resolveWorkspace(expectedWorkspaceId?: unknown): Promise<string | Response> {
  let workspaceId: string | null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    return jsonError(403, "workspace_unavailable");
  }
  if (!workspaceId) return jsonError(403, "workspace_unavailable");
  const expected = cleanString(expectedWorkspaceId);
  if (expected && expected !== workspaceId) return jsonError(403, "workspace_scope_mismatch");
  return workspaceId;
}

async function requireWritePermission(): Promise<boolean> {
  try {
    assertWritable();
    await requireWorkspacePermission("items.manage");
    return true;
  } catch {
    return false;
  }
}

/**
 * `GET /api/workspace/knowledge` — authenticated, workspace-scoped.
 * Without a query this lists the workspace's knowledge documents; with
 * `?q=...` (or `?query=...`) it hybrid-searches private chunks instead.
 * Optional `?workspaceId=` must equal the caller's active workspace.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const resolved = await resolveWorkspace(params.get("workspaceId") ?? undefined);
  if (resolved instanceof Response) return resolved;
  const workspaceId = resolved;

  const query = cleanString(params.get("q") ?? params.get("query") ?? "");
  const limitRaw = Number.parseInt(params.get("limit") ?? "", 10);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : undefined;

  try {
    if (query) {
      const results = await searchWorkspaceKnowledge(workspaceId, query, { limit });
      return Response.json(
        { ok: true, query, results, sources: results },
        { headers: NO_STORE_HEADERS },
      );
    }
    const documents = await listWorkspaceDocuments(workspaceId);
    return Response.json(
      {
        ok: true,
        documents,
        documentCount: documents.length,
        chunkCount: documents.reduce((total, document) => total + document.chunkCount, 0),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return jsonError(503, "knowledge_unavailable");
  }
}

/**
 * `POST /api/workspace/knowledge` — ingest one document into the caller's
 * workspace. Body: `{ workspaceId?, sourceType, sourceName?, sourceUrl?, url?,
 * text? | content? | fileBase64? | fileName? }`. PDF/DOCX files arrive as
 * base64; CSV/note text and URLs are extracted server-side by the store.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await requireWritePermission())) return jsonError(403, "forbidden");

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError(400, "invalid_request");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonError(400, "invalid_request");
  }
  const record = payload as Record<string, unknown>;

  const resolved = await resolveWorkspace(record.workspaceId);
  if (resolved instanceof Response) return resolved;
  const workspaceId = resolved;

  const sourceTypeRaw = cleanString(record.sourceType ?? record.source_type);
  if (sourceTypeRaw && !isSourceType(sourceTypeRaw)) return jsonError(400, "invalid_request");
  const text = cleanString(record.text ?? record.content);
  const fileBase64 = cleanString(record.fileBase64 ?? record.file_base64);
  const url = cleanString(record.url ?? record.sourceUrl ?? record.source_url);
  const fileName = cleanString(record.fileName ?? record.file_name);
  if (text.length > MAX_BODY_TEXT_CHARS) return jsonError(400, "invalid_request");
  if (fileBase64.length > MAX_FILE_BASE64_CHARS) return jsonError(413, "payload_too_large");
  if (!text && !fileBase64 && !url) return jsonError(400, "invalid_request");

  let sourceType: WorkspaceKnowledgeSourceType;
  if (isSourceType(sourceTypeRaw)) {
    sourceType = sourceTypeRaw;
  } else if (fileName.toLowerCase().endsWith(".pdf")) {
    sourceType = "pdf";
  } else if (fileName.toLowerCase().endsWith(".docx")) {
    sourceType = "docx";
  } else if (fileName.toLowerCase().endsWith(".csv")) {
    sourceType = "csv";
  } else if (url) {
    sourceType = "url";
  } else {
    sourceType = "note";
  }

  try {
    const result = await ingestWorkspaceDocument({
      workspaceId,
      sourceType,
      sourceName: cleanString(record.sourceName ?? record.source_name) || fileName || undefined,
      sourceUrl: url || null,
      text: text || undefined,
      fileBase64: fileBase64 || undefined,
      fileName: fileName || undefined,
    });
    return Response.json(
      {
        ok: true,
        document: {
          documentId: result.documentId,
          source_name: result.sourceName,
          sourceName: result.sourceName,
          source_type: result.sourceType,
          sourceType: result.sourceType,
          source_url: result.sourceUrl,
          sourceUrl: result.sourceUrl,
          chunkCount: result.chunkCount,
        },
        chunkCount: result.chunkCount,
        chunksInserted: result.chunksInserted,
        inserted: result.inserted,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return jsonError(503, "knowledge_unavailable");
  }
}
