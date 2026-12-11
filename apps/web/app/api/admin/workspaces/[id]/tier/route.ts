import { getStrictOwnerSession, strictOwnerGateResponse } from "@/lib/auth/admin-session";
import { normalizePlanTier, updateWorkspaceTierSettings } from "@/lib/phase4/tiers";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `PATCH /api/admin/workspaces/[id]/tier` — strict-owner only. Updates
 * `workspace_tier_settings.plan_tier` (`free` | `pro` | `agency`) for one
 * workspace; entitlement defaults (`max_knowledge_files`,
 * `daily_competitor_monitor`) are synced by `updateWorkspaceTierSettings`
 * and persisted via upsert on `workspace_id`.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const denied = strictOwnerGateResponse(await getStrictOwnerSession());
  if (denied) return denied;

  const { id: workspaceId } = await params;
  if (!UUID_PATTERN.test(workspaceId)) {
    return Response.json(
      { ok: false, error: "invalid_workspace_id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: "invalid_request" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const record =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const planTier = record
    ? normalizePlanTier(record.plan_tier ?? record.planTier ?? record.tier)
    : null;
  if (!planTier) {
    return Response.json(
      { ok: false, error: "invalid_plan_tier" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const db = supabaseAdmin();
    const { data: workspace, error: workspaceError } = await db
      .from("workspaces")
      .select("id")
      .eq("id", workspaceId)
      .maybeSingle();
    if (workspaceError) throw new Error(`load workspaces: ${workspaceError.message}`);
    if (!workspace) {
      return Response.json(
        { ok: false, error: "workspace_not_found" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const result = await updateWorkspaceTierSettings(
      workspaceId,
      { plan_tier: planTier },
      { client: db },
    );
    if (!result.ok) {
      const status = result.code === "entitlement_denied" ? 403 : 400;
      return Response.json(
        { ok: false, error: result.code, reason: result.reason },
        { status, headers: NO_STORE_HEADERS },
      );
    }
    return Response.json(
      {
        ok: true,
        workspace_id: workspaceId,
        settings: result.settings,
        tier: result.settings.plan_tier,
        planTier: result.settings.plan_tier,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return Response.json(
      { ok: false, error: "tier_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
