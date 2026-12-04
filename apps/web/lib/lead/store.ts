import "server-only";

import { assertNoSecretsInPayload } from "@/lib/ai/contracts";
import type { TypedRead } from "@/lib/ai/store";
import {
  type BriefSnapshot,
  isBriefSnapshot,
  isSafeQuickLinkUrl,
  isScanReceipt,
  isWorkspaceTodo,
  type PersistedRailMessage,
  type RailQuickLinkCard,
  type RailWriteActionName,
  type TodoPriority,
  type TodoSourceKind,
  type TodoStatus,
  type WorkspaceTodo,
} from "@/lib/lead/contracts";
import {
  MOCK_AUTH_QUICK_LINKS,
  MOCK_BRIEF_SNAPSHOT,
  MOCK_RAIL_CONVERSATION,
  MOCK_WORKSPACE_TODOS,
} from "@/lib/mock/previews";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, requireActorId, writeScope } from "@/lib/workspaces/scoped";

function isMissingRelation(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "42883") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("schema cache");
}

function mapBriefRow(row: Record<string, unknown>): BriefSnapshot | null {
  const meta = (row.meta ?? {}) as { scanReceipt?: unknown; evidenceGaps?: unknown };
  const receipt = meta.scanReceipt;
  const candidate: BriefSnapshot = {
    scanReceipt: isScanReceipt(receipt) ? receipt : undefined,
    evidenceGaps:
      Array.isArray(meta.evidenceGaps) &&
      meta.evidenceGaps.every(
        (g): g is { source: string; reason: string } =>
          !!g &&
          typeof g === "object" &&
          typeof (g as { source: unknown }).source === "string" &&
          typeof (g as { reason: unknown }).reason === "string",
      )
        ? (meta.evidenceGaps as { source: string; reason: string }[])
        : undefined,
    id: typeof row.id === "string" ? row.id : undefined,
    briefDate: String(row.brief_date ?? ""),
    origin: String(row.origin ?? "") as BriefSnapshot["origin"],
    heroHighlight: row.hero_highlight as BriefSnapshot["heroHighlight"],
    trendSeries: Array.isArray(row.trend_series)
      ? (row.trend_series as BriefSnapshot["trendSeries"])
      : [],
    newsHighlights: Array.isArray(row.news_highlights)
      ? (row.news_highlights as BriefSnapshot["newsHighlights"])
      : [],
    suggestions: Array.isArray(row.suggestions)
      ? (row.suggestions as BriefSnapshot["suggestions"])
      : [],
    generatedAt:
      typeof row.updated_at === "string"
        ? row.updated_at
        : typeof row.created_at === "string"
          ? row.created_at
          : new Date().toISOString(),
  };
  return isBriefSnapshot(candidate) ? candidate : null;
}

function mapTodoRow(row: Record<string, unknown>): WorkspaceTodo | null {
  const candidate: WorkspaceTodo = {
    id: String(row.id ?? ""),
    briefId: typeof row.brief_id === "string" ? row.brief_id : null,
    title: String(row.title ?? ""),
    rationale: String(row.rationale ?? ""),
    priority: String(row.priority ?? "medium") as TodoPriority,
    status: String(row.status ?? "pending") as TodoStatus,
    sourceKind: String(row.source_kind ?? "raily") as TodoSourceKind,
    evidenceUrls: Array.isArray(row.evidence_urls)
      ? row.evidence_urls.filter((u): u is string => typeof u === "string")
      : [],
    feedbackNote: String(row.feedback_note ?? ""),
    idempotencyKey: typeof row.idempotency_key === "string" ? row.idempotency_key : null,
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
    completedAt: typeof row.completed_at === "string" ? row.completed_at : null,
  };
  return isWorkspaceTodo(candidate) ? candidate : null;
}

/** Read latest Live Brief snapshot for the active workspace; safe if table is not yet migrated. */
export async function readLatestBriefSnapshot(): Promise<TypedRead<BriefSnapshot>> {
  if (appVariant() === "mockup") {
    return { status: "ok", value: { ...MOCK_BRIEF_SNAPSHOT } };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { status: "empty" };
    const { data, error } = await supabaseAdmin()
      .from("workspace_brief_snapshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("brief_date", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      return isMissingRelation(error) ? { status: "empty" } : { status: "error" };
    }
    if (!data) return { status: "empty" };
    const mapped = mapBriefRow(data as Record<string, unknown>);
    if (!mapped) return { status: "empty" };
    return { status: "ok", value: mapped, updatedAt: mapped.generatedAt };
  } catch {
    return { status: "error" };
  }
}

/** Upsert a Brief snapshot for a workspace (user action or Cron batch). */
export async function upsertBriefSnapshot(
  snapshot: BriefSnapshot,
  workspaceId?: string,
  meta: Record<string, unknown> = {},
): Promise<string | null> {
  if (appVariant() === "mockup") return snapshot.id ?? "mock-brief";
  if (!isBriefSnapshot(snapshot)) throw new Error("brief snapshot invalid");
  if (!assertNoSecretsInPayload(snapshot).ok || !assertNoSecretsInPayload(meta).ok) {
    throw new Error("brief snapshot rejected: secret payload");
  }
  const targetWs = workspaceId?.trim() || (await writeScope()).workspaceId;
  if (!targetWs) throw new Error("workspace context missing");

  const { data, error } = await supabaseAdmin()
    .from("workspace_brief_snapshots")
    .upsert(
      {
        workspace_id: targetWs,
        brief_date: snapshot.briefDate,
        origin: snapshot.origin,
        hero_highlight: snapshot.heroHighlight,
        trend_series: snapshot.trendSeries,
        news_highlights: snapshot.newsHighlights,
        suggestions: snapshot.suggestions,
        meta: {
          ...meta,
          scanReceipt: snapshot.scanReceipt,
          evidenceGaps: snapshot.evidenceGaps ?? [],
          generatedAt: snapshot.generatedAt,
        },
      },
      { onConflict: "workspace_id,brief_date" },
    )
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`brief upsert: ${error.message}`);
  return typeof (data as { id?: unknown } | null)?.id === "string"
    ? String((data as { id: string }).id)
    : null;
}

/** List workspace To-dos ordered newest first; returns empty array if table is not yet migrated. */
export async function listWorkspaceTodos(limit = 50): Promise<WorkspaceTodo[]> {
  if (appVariant() === "mockup") return [...MOCK_WORKSPACE_TODOS];
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return [];
    const { data, error } = await supabaseAdmin()
      .from("workspace_todos")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(Math.min(100, Math.max(1, limit)));
    if (error || !data) return [];
    return (data as Record<string, unknown>[])
      .map(mapTodoRow)
      .filter((row): row is WorkspaceTodo => row !== null);
  } catch {
    return [];
  }
}

/** Create a workspace To-do item (idempotent when idempotencyKey is supplied). */
export async function createWorkspaceTodo(input: {
  title: string;
  rationale?: string;
  priority?: TodoPriority;
  sourceKind?: TodoSourceKind;
  briefId?: string | null;
  evidenceUrls?: string[];
  idempotencyKey?: string | null;
}): Promise<WorkspaceTodo | null> {
  if (appVariant() === "mockup") return null;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > 240) throw new Error("todo title invalid");
  if (!assertNoSecretsInPayload(input).ok) throw new Error("todo rejected: secret payload");
  const evidenceUrls = (input.evidenceUrls ?? []).filter((u) => isSafeQuickLinkUrl(u));
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const actorId = await requireActorId();
  const idempotencyKey =
    typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 128)
      : null;

  const row = {
    workspace_id: scope.workspaceId,
    brief_id: input.briefId ?? null,
    title,
    rationale: (input.rationale ?? "").trim().slice(0, 1000),
    priority: input.priority ?? "medium",
    status: "pending" as const,
    source_kind: input.sourceKind ?? "raily",
    evidence_urls: evidenceUrls,
    idempotency_key: idempotencyKey,
    created_by: actorId,
  };

  const query = idempotencyKey
    ? supabaseAdmin()
        .from("workspace_todos")
        .upsert(row, { onConflict: "workspace_id,idempotency_key" })
    : supabaseAdmin().from("workspace_todos").insert(row);

  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new Error(`todo write: ${error.message}`);
  return data ? mapTodoRow(data as Record<string, unknown>) : null;
}

/** Update status and optional feedback note for a workspace To-do item. */
export async function updateWorkspaceTodoStatus(
  todoId: string,
  status: TodoStatus,
  feedbackNote?: string,
): Promise<WorkspaceTodo | null> {
  if (appVariant() === "mockup") return null;
  if (!todoId?.trim()) throw new Error("todo id missing");
  if (!["pending", "done", "dismissed"].includes(status)) throw new Error("todo status invalid");
  if (!assertNoSecretsInPayload({ feedbackNote }).ok) throw new Error("todo note rejected");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");

  const { data, error } = await supabaseAdmin()
    .from("workspace_todos")
    .update({
      status,
      ...(feedbackNote !== undefined ? { feedback_note: feedbackNote.trim().slice(0, 500) } : {}),
      completed_at: status === "done" ? new Date().toISOString() : null,
    })
    .eq("id", todoId.trim())
    .eq("workspace_id", scope.workspaceId)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`todo status update: ${error.message}`);
  return data ? mapTodoRow(data as Record<string, unknown>) : null;
}

export type RailConversationHistory = {
  conversationId: string | null;
  mode: "onboarding" | "lead";
  messages: PersistedRailMessage[];
  quickLinks: RailQuickLinkCard[];
};

/** Read cross-device Rail conversation history for the current workspace member. */
export async function readRailConversationHistory(limit = 40): Promise<RailConversationHistory> {
  if (appVariant() === "mockup") {
    return {
      conversationId: "mock-conv",
      mode: "lead",
      messages: [...MOCK_RAIL_CONVERSATION],
      quickLinks: [...MOCK_AUTH_QUICK_LINKS],
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    const accountId = await requireActorId();
    if (!workspaceId || !accountId) {
      return { conversationId: null, mode: "lead", messages: [], quickLinks: [] };
    }
    const { data: conv, error: convErr } = await supabaseAdmin()
      .from("rail_conversations")
      .select("id,mode")
      .eq("workspace_id", workspaceId)
      .eq("account_id", accountId)
      .maybeSingle();
    if (convErr || !conv) {
      return { conversationId: null, mode: "lead", messages: [], quickLinks: [] };
    }
    const convRow = conv as { id: string; mode?: string };
    const { data: rows, error: msgErr } = await supabaseAdmin()
      .from("rail_messages")
      .select("id,role,content,payload,created_at")
      .eq("conversation_id", convRow.id)
      .eq("workspace_id", workspaceId)
      .eq("account_id", accountId)
      .order("created_at", { ascending: true })
      .limit(Math.min(100, Math.max(1, limit)));
    if (msgErr || !rows) {
      return {
        conversationId: convRow.id,
        mode: convRow.mode === "onboarding" ? "onboarding" : "lead",
        messages: [],
        quickLinks: [],
      };
    }

    const messages: PersistedRailMessage[] = (rows as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      role: r.role === "assistant" ? "assistant" : "user",
      content: String(r.content ?? ""),
      payload:
        r.payload && typeof r.payload === "object"
          ? (r.payload as PersistedRailMessage["payload"])
          : {},
      createdAt: String(r.created_at ?? ""),
    }));

    const latestLinks = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && Array.isArray(m.payload?.quickLinks))
      ?.payload?.quickLinks;

    return {
      conversationId: convRow.id,
      mode: convRow.mode === "onboarding" ? "onboarding" : "lead",
      messages,
      quickLinks: Array.isArray(latestLinks) ? latestLinks : [],
    };
  } catch {
    return { conversationId: null, mode: "lead", messages: [], quickLinks: [] };
  }
}

/** Persist one message in the member's cross-device Rail conversation. */
export async function appendRailConversationMessage(input: {
  role: "user" | "assistant";
  content: string;
  mode?: "onboarding" | "lead";
  payload?: Record<string, unknown>;
  idempotencyKey?: string | null;
  workspaceId?: string;
  accountId?: string;
}): Promise<string | null> {
  if (appVariant() === "mockup") return "mock-msg";
  const content = typeof input.content === "string" ? input.content.trim() : "";
  if (!content || content.length > 16_000) throw new Error("rail message content invalid");
  if (!assertNoSecretsInPayload({ content, payload: input.payload }).ok) {
    throw new Error("rail message rejected: secret payload");
  }
  const targetWs = input.workspaceId?.trim() || (await writeScope()).workspaceId;
  if (!targetWs) throw new Error("workspace context missing");
  const actorId = input.accountId?.trim() || (await requireActorId());

  const { data: conv, error: convErr } = await supabaseAdmin()
    .from("rail_conversations")
    .upsert(
      {
        workspace_id: targetWs,
        account_id: actorId,
        mode: input.mode ?? "lead",
        last_message_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,account_id" },
    )
    .select("id")
    .single();
  if (convErr || !conv)
    throw new Error(`rail conversation upsert: ${convErr?.message ?? "failed"}`);

  const convId = String((conv as { id: string }).id);
  const idempotencyKey =
    typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 128)
      : null;

  const msgRow = {
    conversation_id: convId,
    workspace_id: targetWs,
    account_id: actorId,
    role: input.role,
    content,
    payload: input.payload ?? {},
    idempotency_key: idempotencyKey,
  };

  const query = idempotencyKey
    ? supabaseAdmin()
        .from("rail_messages")
        .upsert(msgRow, { onConflict: "conversation_id,idempotency_key" })
    : supabaseAdmin().from("rail_messages").insert(msgRow);

  const { data: msg, error: msgErr } = await query.select("id").maybeSingle();
  if (msgErr) throw new Error(`rail message write: ${msgErr.message}`);
  return typeof (msg as { id?: unknown } | null)?.id === "string"
    ? String((msg as { id: string }).id)
    : null;
}

/** Enforce server-side idempotency for Structured JSON Write Tool executions. */
export async function checkAndRecordWriteIdempotency<T extends Record<string, unknown>>(
  workspaceId: string,
  idempotencyKey: string,
  actionName: RailWriteActionName,
  accountId: string | null,
  run: () => Promise<T>,
): Promise<{ replayed: boolean; result: T }> {
  const ws = workspaceId?.trim();
  const key = idempotencyKey?.trim();
  if (!ws) throw new Error("workspace context missing");
  if (!key || key.length > 128) throw new Error("idempotencyKey invalid");
  if (appVariant() === "mockup") {
    return { replayed: false, result: await run() };
  }

  const { data: existing, error: readErr } = await supabaseAdmin()
    .from("rail_write_idempotency")
    .select("result")
    .eq("workspace_id", ws)
    .eq("idempotency_key", key)
    .maybeSingle();
  if (readErr && !isMissingRelation(readErr)) {
    throw new Error(`idempotency read: ${readErr.message}`);
  }
  if (existing) {
    return { replayed: true, result: (existing as { result: T }).result };
  }

  const result = await run();
  if (!assertNoSecretsInPayload(result).ok) {
    throw new Error("idempotency result rejected: secret payload");
  }

  const { error: writeErr } = await supabaseAdmin().from("rail_write_idempotency").upsert(
    {
      workspace_id: ws,
      idempotency_key: key,
      action_name: actionName,
      account_id: accountId,
      result,
    },
    { onConflict: "workspace_id,idempotency_key" },
  );
  if (writeErr && !isMissingRelation(writeErr)) {
    throw new Error(`idempotency write: ${writeErr.message}`);
  }
  return { replayed: false, result };
}

/** Record workspace user activity (best-effort; never breaks page loads before migration). */
export async function touchWorkspaceActivity(workspaceId?: string): Promise<void> {
  if (appVariant() === "mockup") return;
  try {
    const targetWs = workspaceId?.trim() || (await activeWorkspaceId());
    if (!targetWs) return;
    await supabaseAdmin().rpc("touch_workspace_activity", { p_workspace: targetWs });
  } catch {
    // Non-fatal until migration is applied.
  }
}
