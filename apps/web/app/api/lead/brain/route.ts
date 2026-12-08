import { NextResponse } from "next/server";

import {
  deleteJarvisFeedback,
  deleteJarvisMemory,
  deleteJarvisPlaybook,
  JarvisBrainRejectedError,
  type JarvisBrainState,
  readJarvisBrain,
  recordJarvisFeedback,
  saveJarvisMemory,
  saveJarvisPlaybook,
} from "@/lib/rail/jarvis-brain";
import { resolveRailSession } from "@/lib/rail/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function trimText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function firstText(values: unknown[], max: number): string {
  for (const value of values) {
    const text = trimText(value, max);
    if (text) return text;
  }
  return "";
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return isPlainObject(body) ? body : null;
  } catch {
    return null;
  }
}

function json(data: Record<string, unknown>, status = 200): Response {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export async function GET(): Promise<Response> {
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return json({ ok: false, code: "unauthenticated" }, 401);
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return json({ ok: false, code: "workspace_required" }, 403);
  }

  try {
    const brain = await readJarvisBrain();
    return json({ ok: true, brain });
  } catch {
    return json({ ok: false, code: "brain_read_failed" }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return json({ ok: false, code: "unauthenticated" }, 401);
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return json({ ok: false, code: "workspace_required" }, 403);
  }
  const canWrite = session.role !== "viewer";
  if (!canWrite) {
    return json({ ok: false, code: "unauthorized" }, 403);
  }

  const body = await readBody(request);
  if (!body) {
    return json({ ok: false, code: "invalid_json" }, 400);
  }

  const action = body.action;
  if (action !== "memory" && action !== "playbook" && action !== "feedback") {
    return json({ ok: false, code: "invalid_action" }, 400);
  }

  try {
    if (action === "memory") {
      const memory = isPlainObject(body.memory) ? body.memory : body;
      const text = firstText([memory.text, memory.content], 600);
      if (!text) {
        return json({ ok: false, code: "invalid_memory" }, 400);
      }
      const kind = memory.kind;
      if (
        kind !== undefined &&
        kind !== "" &&
        kind !== "preference" &&
        kind !== "fact" &&
        kind !== "decision"
      ) {
        return json({ ok: false, code: "invalid_memory_kind" }, 400);
      }
      const brain = await saveJarvisMemory({
        text,
        ...(kind === "preference" || kind === "fact" || kind === "decision" ? { kind } : {}),
      });
      return json({ ok: true, brain });
    }

    if (action === "playbook") {
      const playbook = isPlainObject(body.playbook) ? body.playbook : body;
      const title = trimText(playbook.title, 120);
      const instructions = trimText(playbook.instructions, 2000);
      if (!title || !instructions) {
        return json({ ok: false, code: "invalid_playbook" }, 400);
      }
      const triggerKeywords = Array.isArray(playbook.triggerKeywords)
        ? playbook.triggerKeywords
            .filter((keyword): keyword is string => typeof keyword === "string")
            .map((keyword) => keyword.trim())
            .filter(Boolean)
            .slice(0, 20)
        : undefined;
      const brain = await saveJarvisPlaybook({
        title,
        instructions,
        ...(triggerKeywords ? { triggerKeywords } : {}),
      });
      return json({ ok: true, brain });
    }

    const feedback = isPlainObject(body.feedback) ? body.feedback : body;
    const rating = feedback.rating;
    if (rating !== "up" && rating !== "down") {
      return json({ ok: false, code: "invalid_rating" }, 400);
    }
    const message = firstText([feedback.message, feedback.prompt, feedback.question], 800);
    if (!message) {
      return json({ ok: false, code: "invalid_feedback" }, 400);
    }
    const reply = firstText(
      [feedback.reply, feedback.replyExcerpt, feedback.response, feedback.answer],
      1200,
    );
    const correction = firstText([feedback.correction, feedback.note], 400);
    const brain = await recordJarvisFeedback({
      rating,
      message,
      reply,
      ...(correction ? { correction } : {}),
    });
    return json({ ok: true, brain });
  } catch (error) {
    if (error instanceof JarvisBrainRejectedError) {
      return json({ ok: false, code: error.code }, 400);
    }
    return json({ ok: false, code: "brain_write_failed" }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return json({ ok: false, code: "unauthenticated" }, 401);
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return json({ ok: false, code: "workspace_required" }, 403);
  }
  const canWrite = session.role !== "viewer";
  if (!canWrite) {
    return json({ ok: false, code: "unauthorized" }, 403);
  }

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = (url.searchParams.get("id") ?? "").trim();
  if (kind !== "memory" && kind !== "playbook" && kind !== "feedback") {
    return json({ ok: false, code: "invalid_kind" }, 400);
  }
  if (!id) {
    return json({ ok: false, code: "invalid_id" }, 400);
  }

  try {
    let brain: JarvisBrainState;
    if (kind === "memory") {
      brain = await deleteJarvisMemory(id);
    } else if (kind === "playbook") {
      brain = await deleteJarvisPlaybook(id);
    } else {
      brain = await deleteJarvisFeedback(id);
    }
    return json({ ok: true, brain });
  } catch {
    return json({ ok: false, code: "brain_write_failed" }, 500);
  }
}
