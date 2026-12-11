import { loadAdminOverview } from "@/lib/admin/overview";
import { getStrictOwnerSession, strictOwnerGateResponse } from "@/lib/auth/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

/**
 * `GET /api/admin/overview` — strict-owner only (401 unauthenticated,
 * 403 non-owner; Open Access never applies). Returns real counts and rows
 * from `source_registry`, recent `central_knowledge_chunks`, 14-day
 * `rail_guest_quota` summaries, and workspaces joined with tier settings
 * plus per-workspace activation counts.
 */
export async function GET(): Promise<Response> {
  const denied = strictOwnerGateResponse(await getStrictOwnerSession());
  if (denied) return denied;

  try {
    const overview = await loadAdminOverview();
    return Response.json({ ok: true, overview }, { headers: NO_STORE_HEADERS });
  } catch {
    return Response.json(
      { ok: false, error: "overview_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
