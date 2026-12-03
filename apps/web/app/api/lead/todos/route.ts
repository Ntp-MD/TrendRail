import { NextResponse } from "next/server";

import type { TodoPriority, TodoStatus } from "@/lib/lead/contracts";
import {
  createWorkspaceTodo,
  listWorkspaceTodos,
  touchWorkspaceActivity,
  updateWorkspaceTodoStatus,
} from "@/lib/lead/store";
import { resolveRailSession } from "@/lib/rail/session";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  if (appVariant() === "mockup") {
    return NextResponse.json({ ok: true, todos: await listWorkspaceTodos() });
  }
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return NextResponse.json({ ok: false, code: "unauthenticated" }, { status: 401 });
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return NextResponse.json({ ok: false, code: "workspace_required" }, { status: 403 });
  }
  return NextResponse.json({ ok: true, todos: await listWorkspaceTodos() });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, code: "invalid_json" }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return NextResponse.json({ ok: false, code: "invalid_title" }, { status: 400 });
  const priority: TodoPriority = ["high", "medium", "low"].includes(String(body.priority))
    ? (String(body.priority) as TodoPriority)
    : "medium";

  if (appVariant() === "mockup") {
    const now = new Date().toISOString();
    return NextResponse.json({
      ok: true,
      todo: {
        id: `mock-todo-${Date.now()}`,
        title,
        rationale: typeof body.rationale === "string" ? body.rationale.trim() : "",
        priority,
        status: "pending",
        sourceKind: "user",
        evidenceUrls: [],
        feedbackNote: "",
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      },
    });
  }

  const session = await resolveRailSession();
  if (!session.signedIn) return NextResponse.json({ ok: false, code: "unauthenticated" }, { status: 401 });
  if (session.mode !== "member" || !session.workspaceId || session.role === "viewer") {
    return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 403 });
  }

  await touchWorkspaceActivity(session.workspaceId);
  const created = await createWorkspaceTodo({
    title,
    rationale: typeof body.rationale === "string" ? body.rationale : "",
    priority,
    sourceKind: "user",
  });
  return NextResponse.json({ ok: true, todo: created });
}

export async function PATCH(request: Request): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, code: "invalid_json" }, { status: 400 });
  }

  const todoId = typeof body.todoId === "string" ? body.todoId.trim() : "";
  const status = String(body.status) as TodoStatus;
  if (!todoId || !["pending", "done", "dismissed"].includes(status)) {
    return NextResponse.json({ ok: false, code: "invalid_payload" }, { status: 400 });
  }
  const feedbackNote = typeof body.feedbackNote === "string" ? body.feedbackNote : undefined;

  if (appVariant() === "mockup") {
    return NextResponse.json({
      ok: true,
      todo: { id: todoId, status, feedbackNote: feedbackNote ?? "" },
    });
  }

  const session = await resolveRailSession();
  if (!session.signedIn) return NextResponse.json({ ok: false, code: "unauthenticated" }, { status: 401 });
  if (session.mode !== "member" || !session.workspaceId || session.role === "viewer") {
    return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 403 });
  }

  await touchWorkspaceActivity(session.workspaceId);
  const updated = await updateWorkspaceTodoStatus(todoId, status, feedbackNote);
  return NextResponse.json({ ok: true, todo: updated });
}
