import { getStrictOwnerSession, strictOwnerGateResponse } from "@/lib/auth/admin-session";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `DELETE /api/admin/chunks/[id]` — strict-owner only. Deletes one bad or
 * PR-leaked row from `central_knowledge_chunks` by id (service role).
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const denied = strictOwnerGateResponse(await getStrictOwnerSession());
  if (denied) return denied;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return Response.json(
      { ok: false, error: "invalid_chunk_id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { data, error } = await supabaseAdmin()
      .from("central_knowledge_chunks")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw new Error(`delete central_knowledge_chunks: ${error.message}`);
    if (!data || data.length === 0) {
      return Response.json(
        { ok: false, error: "chunk_not_found" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    return Response.json({ ok: true, id }, { headers: NO_STORE_HEADERS });
  } catch {
    return Response.json(
      { ok: false, error: "chunk_delete_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
