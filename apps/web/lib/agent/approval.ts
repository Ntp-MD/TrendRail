import "server-only";

import { randomUUID } from "node:crypto";

export type ApprovalSession = {
  userId: string;
  workspaceId: string | null;
  email: string;
  membershipActive: boolean;
  permissions: string[];
};

export type ApprovalScope = { userId: string; workspaceId: string; deviceId: string };

type ApprovalArgs = {
  approve: (code: string, scope: ApprovalScope) => Promise<ApprovalScope>;
  session: ApprovalSession;
  body: { code?: unknown };
};

/**
 * Browser approval: identity, workspace and permission come from the verified session.
 * The device id is generated server-side; no form-supplied scope can override it.
 */
export async function approveForSession(
  args: ApprovalArgs,
): Promise<{ ok: true; scope: ApprovalScope } | { ok: false; reason: string }> {
  const code = String(args.body.code ?? "").trim();
  if (!/^\d{8}$/.test(code)) return { ok: false, reason: "invalid_code" };
  if (!args.session.membershipActive || !args.session.workspaceId) {
    return { ok: false, reason: "no_membership" };
  }
  if (!args.session.permissions.includes("collect.run")) {
    return { ok: false, reason: "permission_denied" };
  }
  try {
    const scope = await args.approve(code, {
      userId: args.session.userId,
      workspaceId: args.session.workspaceId,
      deviceId: randomUUID(),
    });
    return { ok: true, scope };
  } catch {
    return { ok: false, reason: "invalid_code" };
  }
}
