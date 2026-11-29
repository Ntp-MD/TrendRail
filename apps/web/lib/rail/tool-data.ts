import "server-only";

import { itemsTable } from "@/lib/data/read-tables";
import { buildWorkspaceCards, type RailTopic, readWorkspaceFacts } from "@/lib/rail/readers";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import type { RailEvidence } from "./knowledge-types";

export type WorkspaceRecord = {
  id: string;
  workspaceId: string;
  title: string;
  content: string;
  url?: string;
  source: string;
  keyword: string;
  score: number;
  views: number | null;
  publishedAt?: string;
};

type ToolDataResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: "unauthorized" | "invalid" | "empty" | "unavailable" };

const LIST_COLUMNS =
  "id,workspace_id,keyword,source,url,title,body,author,score,views,published,archived_at,deleted_at";

function mapRecord(row: Record<string, unknown>): WorkspaceRecord {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    title: String(row.title ?? row.keyword ?? ""),
    content: [row.title, row.body, row.author].filter(Boolean).join("\n"),
    url: typeof row.url === "string" ? row.url : undefined,
    source: String(row.source ?? ""),
    keyword: String(row.keyword ?? ""),
    score: Number(row.score ?? 0),
    views: typeof row.views === "number" ? row.views : null,
    publishedAt: typeof row.published === "string" ? row.published : undefined,
  };
}

function failure(error: { code?: string; message?: string } | null): ToolDataResult<never> {
  if (error?.code === "42501" || /permission|denied|workspace|member/i.test(error?.message ?? "")) {
    return { ok: false, code: "unauthorized" };
  }
  return { ok: false, code: "unavailable" };
}

export async function searchWorkspaceRecords(input: {
  workspaceId: string;
  query: string;
  limit: number;
  filters?: { source?: string; keyword?: string; from?: string; to?: string };
  signal?: AbortSignal;
}): Promise<ToolDataResult<{ items: WorkspaceRecord[]; total: number }>> {
  if (
    !input.workspaceId ||
    !input.query.trim() ||
    input.query.length > 500 ||
    !Number.isInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 50
  ) {
    return { ok: false, code: "invalid" };
  }
  try {
    const client = await createSupabaseServerClient();
    let query = client
      .from(itemsTable())
      .select(LIST_COLUMNS, { count: "exact" })
      .eq("workspace_id", input.workspaceId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .or(
        `title.ilike.%${input.query.replace(/[,%]/g, " ")}%,body.ilike.%${input.query.replace(/[,%]/g, " ")}%`,
      )
      .order("published", { ascending: false, nullsFirst: false })
      .limit(input.limit);
    if (input.filters?.source) query = query.eq("source", input.filters.source);
    if (input.filters?.keyword) query = query.eq("keyword", input.filters.keyword);
    if (input.filters?.from) query = query.gte("published", input.filters.from);
    if (input.filters?.to) query = query.lte("published", `${input.filters.to}T23:59:59`);
    if (input.signal) query = query.abortSignal(input.signal);
    const { data, error, count } = await query;
    if (error) return failure(error);
    return {
      ok: true,
      value: {
        items: (data ?? []).map((row) => mapRecord(row as Record<string, unknown>)),
        total: count ?? 0,
      },
    };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

export async function getWorkspaceRecord(input: {
  workspaceId: string;
  id: string;
  signal?: AbortSignal;
}): Promise<ToolDataResult<WorkspaceRecord>> {
  if (!input.workspaceId || !input.id) return { ok: false, code: "invalid" };
  try {
    const client = await createSupabaseServerClient();
    let query = client
      .from(itemsTable())
      .select(LIST_COLUMNS)
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.id);
    if (input.signal) query = query.abortSignal(input.signal);
    const { data, error } = await query.maybeSingle();
    if (error) return failure(error);
    if (!data) return { ok: false, code: "empty" };
    return { ok: true, value: mapRecord(data as Record<string, unknown>) };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

export async function aggregateWorkspaceRecords(input: {
  workspaceId: string;
  query: string;
  operation: "count" | "sum" | "avg" | "min" | "max";
  field: "views" | "score";
  filters?: { source?: string; keyword?: string; from?: string; to?: string };
  signal?: AbortSignal;
}): Promise<ToolDataResult<{ value: number; rows: number }>> {
  if (!input.workspaceId || !input.query.trim()) return { ok: false, code: "invalid" };
  try {
    const client = await createSupabaseServerClient();
    let query = client.rpc("rail_aggregate_workspace_records", {
      p_workspace: input.workspaceId,
      p_query: input.query,
      p_operation: input.operation,
      p_field: input.field,
      p_filters: input.filters ?? {},
    });
    if (input.signal) query = query.abortSignal(input.signal);
    const { data, error } = await query;
    if (error) return failure(error);
    const value = data as { value?: unknown; rows?: unknown } | null;
    return {
      ok: true,
      value: {
        value: typeof value?.value === "number" ? value.value : 0,
        rows: typeof value?.rows === "number" ? value.rows : 0,
      },
    };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

export async function assertRailSourceAccess(input: {
  workspaceId: string;
  source: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  if (!input.workspaceId) return false;
  try {
    const client = await createSupabaseServerClient();
    let query = client.rpc("rail_source_allowed", {
      p_workspace: input.workspaceId,
      p_source: input.source,
    });
    if (input.signal) query = query.abortSignal(input.signal);
    const { data, error } = await query;
    return !error && data === true;
  } catch {
    return false;
  }
}

const TOPIC_SOURCE: Record<string, RailTopic> = {
  profile: "profile",
  competitors: "competitors",
  plan: "plan",
  jobs: "jobs",
  analyses: "analysis",
  analysis: "analysis",
  items: "items",
};

export async function getWorkspaceContext(input: {
  workspaceId: string;
  topic: string;
  signal?: AbortSignal;
}): Promise<ToolDataResult<{ evidence: RailEvidence[]; value: Record<string, unknown> }>> {
  const topic = TOPIC_SOURCE[input.topic];
  if (!topic) return { ok: false, code: "invalid" };
  if (
    !(await assertRailSourceAccess({
      workspaceId: input.workspaceId,
      source: input.topic,
      signal: input.signal,
    }))
  ) {
    return { ok: false, code: "unauthorized" };
  }
  try {
    const facts = await readWorkspaceFacts([topic]);
    const cards = buildWorkspaceCards(facts);
    const checkedAt = new Date().toISOString();
    return {
      ok: true,
      value: {
        evidence: cards.map((card) => ({
          id: `W:context:${card.kind}`,
          kind: "workspace" as const,
          sourceId: card.kind,
          title: card.titleEn,
          url: card.href,
          content: card.bodyEn,
          checkedAt,
          workspaceId: input.workspaceId,
          metadata: { source: card.kind },
        })),
        value: { topic: input.topic },
      },
    };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}
