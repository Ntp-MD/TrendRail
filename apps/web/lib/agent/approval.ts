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

type PreviewArgs = {
  lookup: (codeHash: string) => Promise<{ label: string; workspaceId: string } | null>;
  hash: (code: string) => string;
  session: ApprovalSession;
  code: string;
};

/** Show what is about to be approved, without ever returning the polling secret. */
export async function previewPairing(
  args: PreviewArgs,
): Promise<{ ok: true; label: string; workspaceId: string } | { ok: false; reason: string }> {
  const code = args.code.trim();
  if (!/^\d{8}$/.test(code)) return { ok: false, reason: "invalid_code" };
  if (!args.session.membershipActive || !args.session.workspaceId) {
    return { ok: false, reason: "no_membership" };
  }
  if (!args.session.permissions.includes("collect.run")) {
    return { ok: false, reason: "permission_denied" };
  }
  const row = await args.lookup(args.hash(code));
  if (!row || row.workspaceId !== args.session.workspaceId) {
    return { ok: false, reason: "invalid_code" };
  }
  return { ok: true, label: row.label, workspaceId: row.workspaceId };
}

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
