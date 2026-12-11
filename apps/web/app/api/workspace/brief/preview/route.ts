import {
  buildMorningBrief,
  createSupabaseMorningBriefStore,
  morningBriefUnsubscribeSecret,
} from "@/lib/phase4/morning-brief";
import { getMorningBriefTransportStatus } from "@/lib/phase4/morning-brief-delivery";
import {
  getTierEntitlements,
  getWorkspaceTierSettings,
  TIER_ENTITLEMENTS,
} from "@/lib/phase4/tiers";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonError(status: number, code: string, reason?: string): Response {
  return Response.json(
    { ok: false, code, error: code, ...(reason ? { reason } : {}) },
    { status, headers: NO_STORE_HEADERS },
  );
}

/**
 * `GET /api/workspace/brief/preview` — live Morning Brief preview for the
 * caller's active workspace: its tier settings and entitlements, transport
 * readiness, and a real brief built from its persona, recent signals, and
 * competitor updates (with the signed unsubscribe link when a secret is
 * configured).
 */
export async function GET(): Promise<Response> {
  let workspaceId: string | null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    return jsonError(403, "workspace_unavailable");
  }
  if (!workspaceId) return jsonError(403, "workspace_unavailable");

  try {
    const settings = await getWorkspaceTierSettings(workspaceId);
    const store = createSupabaseMorningBriefStore();
    const [persona, signals, competitorUpdates] = await Promise.all([
      store.getPersona(workspaceId),
      store.listRecentSignals(workspaceId, 20),
      store.listCompetitorUpdates(workspaceId, 20),
    ]);
    const brief = buildMorningBrief({
      workspace: { id: workspaceId },
      persona,
      signals,
      competitorUpdates,
      unsubscribeSecret: morningBriefUnsubscribeSecret() || null,
    });
    const entitlements = getTierEntitlements(settings.plan_tier);
    return Response.json(
      {
        ok: true,
        brief,
        settings,
        entitlements,
        tierEntitlements: TIER_ENTITLEMENTS,
        transport: getMorningBriefTransportStatus(),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return jsonError(503, "brief_preview_unavailable");
  }
}
