import { NextResponse } from "next/server";

import { assertWritable } from "@/lib/variant";
import { getWorkspaceContext, type WorkspaceContext } from "@/lib/workspaces/context";
import { isExpiryDays as isShareExpiryDays } from "@/lib/workspaces/expiry";
import { can, type WorkspacePermission } from "@/lib/workspaces/permissions";
import {
  createWorkspaceShare,
  normalizeShareAnswerSnapshot,
  type ShareAnswerSnapshot,
} from "@/lib/workspaces/shares";
import { normalizeKeywordScope } from "@/lib/workspaces/shares-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

type ShareContext = WorkspaceContext & {
  workspace: NonNullable<WorkspaceContext["workspace"]>;
};

/**
 * Same gate pattern as `createShareLink` in
 * `app/live/(shell)/workspace-admin-actions.ts`: writes must be enabled,
 * an active workspace must be resolved, then `sharing.manage` is enforced.
 */
async function workspaceContext(): Promise<ShareContext> {
  assertWritable();
  const context = await getWorkspaceContext();
  if (!context.enabled || !context.workspace || !context.accountId) {
    throw new Error("workspace context missing");
  }
  return context as ShareContext;
}

function assertPermission(context: ShareContext, permission: WorkspacePermission): void {
  if (!can(context.workspace.role, permission, context.workspace.isOwner)) {
    throw new Error(`permission denied: ${permission}`);
  }
}

function forbidden(status: 401 | 403): Response {
  return NextResponse.json({ ok: false, code: "forbidden" }, { status, headers: NO_STORE_HEADERS });
}

function invalidRequest(): Response {
  return NextResponse.json(
    { ok: false, code: "invalid_request" },
    { status: 400, headers: NO_STORE_HEADERS },
  );
}

/**
 * `POST /api/workspace/share` — create a workspace-scoped share link for the
 * signed-in caller. Body: `{ keywords?: string[] | string, days?: number,
 * allowDownloads?: boolean, answer?: { question, reply, sources? } }`
 * (`days` defaults to 7 and must be an allowed expiry window; downloads
 * default to off; a non-object `answer` is rejected).
 */
export async function POST(request: Request): Promise<Response> {
  let context: ShareContext;
  try {
    context = await workspaceContext();
    assertPermission(context, "sharing.manage");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("workspace context missing")) return forbidden(401);
    return forbidden(403);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return invalidRequest();
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return invalidRequest();
  }
  const record = payload as Record<string, unknown>;

  const daysRaw = record.days;
  let days = 7;
  if (daysRaw !== undefined) {
    if (typeof daysRaw !== "number" || !isShareExpiryDays(daysRaw)) return invalidRequest();
    days = daysRaw;
  }

  const allowDownloads = record.allowDownloads === true;

  const keywordsRaw = record.keywords;
  let keywords: string[] = [];
  if (Array.isArray(keywordsRaw)) {
    keywords = normalizeKeywordScope(
      keywordsRaw
        .map((value) => (typeof value === "string" ? value : String(value ?? "")))
        .join(","),
    );
  } else if (typeof keywordsRaw === "string") {
    keywords = normalizeKeywordScope(keywordsRaw);
  } else if (keywordsRaw !== undefined && keywordsRaw !== null) {
    return invalidRequest();
  }

  const answerRaw = record.answer;
  let answer: ShareAnswerSnapshot | null = null;
  if (answerRaw !== undefined) {
    if (!answerRaw || typeof answerRaw !== "object" || Array.isArray(answerRaw)) {
      return invalidRequest();
    }
    answer = normalizeShareAnswerSnapshot(answerRaw);
  }

  try {
    const token = await createWorkspaceShare({
      workspaceId: context.workspace.workspaceId,
      keywords,
      days,
      allowDownloads,
      createdBy: context.accountId ?? context.workspace.ownerId,
      ...(answer ? { answer } : {}),
    });
    return NextResponse.json(
      { ok: true, token, url: "/share/" + token, expiresInDays: days },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { ok: false, code: "share_create_failed" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
