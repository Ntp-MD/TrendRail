import {
  getTierEntitlements,
  getWorkspaceTierSettings,
  sanitizeTierSettingsPatch,
  updateWorkspaceTierSettings,
} from "@/lib/phase4/tiers";
import { assertWritable } from "@/lib/variant";
import { activeWorkspaceId, requireWorkspacePermission } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonError(status: number, code: string, reason?: string): Response {
  return Response.json(
    { ok: false, code, error: code, ...(reason ? { reason } : {}) },
    { status, headers: NO_STORE_HEADERS },
  );
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Resolve the caller's active workspace (authenticated membership via
 * `activeWorkspaceId`). An explicit `workspaceId` in the request must match
 * it exactly — a mismatch is a hard 403, so one workspace can never read or
 * mutate another workspace's tier settings.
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
 * `GET /api/workspace/tier` — authenticated, workspace-scoped read of the
 * caller's `workspace_tier_settings` row (free defaults when no row exists
 * yet) plus the entitlements for its plan tier.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const resolved = await resolveWorkspace(params.get("workspaceId") ?? undefined);
  if (resolved instanceof Response) return resolved;

  try {
    const settings = await getWorkspaceTierSettings(resolved);
    const entitlements = getTierEntitlements(settings.plan_tier);
    return Response.json(
      { ok: true, settings, tier: settings.plan_tier, planTier: settings.plan_tier, entitlements },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return jsonError(503, "tier_unavailable");
  }
}

/**
 * `PATCH /api/workspace/tier` — authenticated, workspace-scoped update.
 * Body may carry `plan_tier`, `morning_brief_enabled`,
 * `morning_brief_channel`, `white_label_brand`, `max_knowledge_files`, or
 * `daily_competitor_monitor` (camelCase aliases accepted). Tier-gated
 * fields are rejected for tiers below the entitlement, and an explicit
 * `workspaceId` mismatching the caller's active workspace is a 403.
 */
export async function PATCH(request: Request): Promise<Response> {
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

  const resolved = await resolveWorkspace(record.workspaceId ?? record.workspace_id);
  if (resolved instanceof Response) return resolved;
  const workspaceId = resolved;

  try {
    const current = await getWorkspaceTierSettings(workspaceId);
    const sanitized = sanitizeTierSettingsPatch(record, current);
    if (!sanitized.ok) {
      const status = sanitized.code === "entitlement_denied" ? 403 : 400;
      return jsonError(status, sanitized.code, sanitized.reason);
    }
    if (Object.keys(sanitized.patch).length === 0) {
      return jsonError(400, "invalid_request", "no updatable tier settings were provided");
    }
    const result = await updateWorkspaceTierSettings(workspaceId, sanitized.patch, {
      current,
    });
    if (!result.ok) {
      const status = result.code === "entitlement_denied" ? 403 : 400;
      return jsonError(status, result.code, result.reason);
    }
    const entitlements = getTierEntitlements(result.settings.plan_tier);
    return Response.json(
      {
        ok: true,
        settings: result.settings,
        tier: result.settings.plan_tier,
        planTier: result.settings.plan_tier,
        entitlements,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return jsonError(503, "tier_unavailable");
  }
}
