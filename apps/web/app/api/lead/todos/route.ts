import { after, NextResponse } from "next/server";

import type { TodoPriority, TodoStatus } from "@/lib/lead/contracts";
import {
  createWorkspaceTodo,
  listWorkspaceTodos,
  touchWorkspaceActivity,
  updateWorkspaceTodoStatus,
} from "@/lib/lead/store";
import { resolveRailSession } from "@/lib/rail/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTodoStatus(value: unknown): value is TodoStatus {
  return value === "pending" || value === "done" || value === "dismissed";
}

async function parseBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return isPlainObject(body) ? body : null;
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return NextResponse.json(
      { ok: false, code: "unauthenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return NextResponse.json(
      { ok: false, code: "workspace_required" },
      { status: 403, headers: NO_STORE },
    );
  }
  return NextResponse.json(
    { ok: true, todos: await listWorkspaceTodos() },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  const body = await parseBody(request);
  if (!body) {
    return NextResponse.json(
      { ok: false, code: "invalid_json" },
      { status: 400, headers: NO_STORE },
    );
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 300) {
    return NextResponse.json(
      { ok: false, code: "invalid_title" },
      { status: 400, headers: NO_STORE },
    );
  }
  const rationale = typeof body.rationale === "string" ? body.rationale.trim() : "";
  if (rationale.length > 1000) {
    return NextResponse.json(
      { ok: false, code: "invalid_rationale" },
      { status: 400, headers: NO_STORE },
    );
  }
  const priority: TodoPriority = ["high", "medium", "low"].includes(String(body.priority))
    ? (String(body.priority) as TodoPriority)
    : "medium";

  const session = await resolveRailSession();
  if (!session.signedIn) {
    return NextResponse.json(
      { ok: false, code: "unauthenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (session.mode !== "member" || !session.workspaceId || session.role === "viewer") {
    return NextResponse.json(
      { ok: false, code: "unauthorized" },
      { status: 403, headers: NO_STORE },
    );
  }

  const workspaceId = session.workspaceId;
  after(() => touchWorkspaceActivity(workspaceId));
  try {
    const created = await createWorkspaceTodo({
      title,
      rationale,
      priority,
      sourceKind: "user",
    });
    return NextResponse.json({ ok: true, todo: created }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { ok: false, code: "todo_write_failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const body = await parseBody(request);
  if (!body) {
    return NextResponse.json(
      { ok: false, code: "invalid_json" },
      { status: 400, headers: NO_STORE },
    );
  }

  const todoId = typeof body.todoId === "string" ? body.todoId.trim() : "";
  const status = body.status;
  if (!todoId || !isTodoStatus(status)) {
    return NextResponse.json(
      { ok: false, code: "invalid_payload" },
      { status: 400, headers: NO_STORE },
    );
  }
  const feedbackNote =
    typeof body.feedbackNote === "string" ? body.feedbackNote.trim() : undefined;
  if (feedbackNote !== undefined && feedbackNote.length > 500) {
    return NextResponse.json(
      { ok: false, code: "invalid_feedback_note" },
      { status: 400, headers: NO_STORE },
    );
  }

  const session = await resolveRailSession();
  if (!session.signedIn) {
    return NextResponse.json(
      { ok: false, code: "unauthenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (session.mode !== "member" || !session.workspaceId || session.role === "viewer") {
    return NextResponse.json(
      { ok: false, code: "unauthorized" },
      { status: 403, headers: NO_STORE },
    );
  }

  const workspaceId = session.workspaceId;
  after(() => touchWorkspaceActivity(workspaceId));
  try {
    const updated = await updateWorkspaceTodoStatus(todoId, status, feedbackNote);
    if (!updated) {
      return NextResponse.json(
        { ok: false, code: "not_found" },
        { status: 404, headers: NO_STORE },
      );
    }
    return NextResponse.json({ ok: true, todo: updated }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { ok: false, code: "todo_update_failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
