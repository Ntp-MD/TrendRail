import "server-only";

import { aggregateCollectorStats, type SourceStats } from "@/lib/data/collector-stats";
import { itemsTable, sourceStatusTable } from "@/lib/data/read-tables";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Item } from "@/lib/types";
import { isWritable } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

/** Columns the list/table renders; `body` is only read by the editor detail page. */
const ITEM_LIST_COLUMNS =
  "id,keyword,source,url,canonical_url,title,author,channel_url,score,metric,views,published,asset_path,archived_at,deleted_at,created_at,updated_at";

/** PostgREST filter syntax characters that must never reach an `or(...)` expression. */
const FILTER_UNSAFE = /[,%()*"\\]/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;

function cleanSearchTerm(value: string): string {
  return value.replace(FILTER_UNSAFE, " ").replace(/\s+/g, " ").trim();
}

function isIsoTimestamp(value: string): boolean {
  return ISO_TIMESTAMP.test(value) && !Number.isNaN(Date.parse(value));
}

export type ItemState = "active" | "archived" | "trash";
export type SortKey = "score" | "published" | "created_at" | "source" | "title";

export type ItemQuery = {
  includeBody?: boolean;
  state?: ItemState;
  q?: string;
  /** Exact keyword scope from the context bar. */
  keyword?: string;
  /** Profile/client keyword set when no single keyword is selected. */
  keywords?: string[];
  source?: string;
  sort?: SortKey;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
  from?: string;
  savedSince?: string;
  to?: string;
  /** Public share pages pass an explicit workspace instead of the request cookie. */
  workspaceId?: string | null;
};

export async function queryItems({
  state = "active",
  q = "",
  keyword = "",
  keywords = [],
  source = "",
  sort = "score",
  dir = "desc",
  page = 1,
  pageSize = 25,
  from = "",
  savedSince = "",
  to = "",
  includeBody = false,
  workspaceId: explicitWorkspaceId,
}: ItemQuery): Promise<{ items: Item[]; total: number; page: number; pages: number }> {
  let query = supabaseAdmin()
    .from(itemsTable())
    .select(includeBody ? `${ITEM_LIST_COLUMNS},body` : ITEM_LIST_COLUMNS, { count: "exact" });
  const workspaceId =
    explicitWorkspaceId === undefined ? await activeWorkspaceId() : explicitWorkspaceId;

  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  if (state === "active") query = query.is("deleted_at", null).is("archived_at", null);
  else if (state === "archived")
    query = query.is("deleted_at", null).not("archived_at", "is", null);
  else query = query.not("deleted_at", "is", null);

  if (source) query = query.eq("source", source);
  if (keyword) query = query.eq("keyword", keyword);
  else if (keywords.length) query = query.in("keyword", keywords);
  if (q) {
    const term = cleanSearchTerm(q);
    if (term) {
      query = query.or(
        `title.ilike.%${term}%,body.ilike.%${term}%,source.ilike.%${term}%,author.ilike.%${term}%`,
      );
    }
  }
  if (savedSince && isIsoTimestamp(savedSince)) query = query.gte("created_at", savedSince);
  if (from && ISO_DATE.test(from)) query = query.gte("published", from);
  if (to && ISO_DATE.test(to)) query = query.lte("published", `${to}T23:59:59`);

  const offset = (page - 1) * pageSize;
  let ordered = query.order(sort, { ascending: dir === "asc", nullsFirst: false });
  // Many organic/news rows have no Reach; without a tiebreak the page order is arbitrary.
  if (sort === "score") {
    ordered = ordered.order("published", { ascending: false, nullsFirst: false });
  }
  // A stable id tiebreak keeps rows from shifting between pages at equal sort values.
  ordered = ordered.order("id", { ascending: true });
  const { data, error, count } = await ordered.range(offset, offset + pageSize - 1);

  if (error) throw new Error(`items: ${error.message}`, { cause: error });
  const total = count ?? 0;
  // List rows omit `body` (ITEM_LIST_COLUMNS); nothing on the list/table renders it.
  return {
    items: (data ?? []) as unknown as Item[],
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function countArchived(): Promise<{
  total: number;
  bySource: Record<string, number>;
}> {
  const workspaceId = await activeWorkspaceId();
  if (!workspaceId) return { total: 0, bySource: {} };
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("archive_source_counts", { p_workspace: workspaceId });
  if (error) throw new Error(`archive: ${error.message}`);
  const bySource: Record<string, number> = {};
  let total = 0;
  for (const row of data ?? []) {
    const count = Number(row.item_count);
    total += count;
    if (row.source) bySource[row.source] = count;
  }
  return { total, bySource };
}

export async function getItem(id: string): Promise<Item | null> {
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin().from(itemsTable()).select("*").eq("id", id);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`item: ${error.message}`);
  return (data as Item) ?? null;
}

export async function getSourceStatus(): Promise<
  Record<string, { ok: boolean; message: string; at: string; count: number }>
> {
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin().from(sourceStatusTable()).select("source,ok,error,checked_at,count");
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query;
  if (error) throw new Error(`source_status: ${error.message}`);
  return Object.fromEntries(
    (data ?? []).map(
      (row: {
        source: string;
        ok: boolean;
        error: string | null;
        checked_at: string;
        count: number | null;
      }) => [
        row.source,
        {
          ok: row.ok,
          message: row.error ?? "",
          at: row.checked_at,
          count: row.count ?? 0,
        },
      ],
    ),
  );
}

/** Owner-only accepted/rejected totals; public live intentionally omits them. */
export async function getCollectorStats(): Promise<Record<string, SourceStats>> {
  if (!isWritable()) return {};
  const userId = process.env.SUPABASE_USER_ID;
  if (!userId) return {};
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin().from("collector_state").select("connector_id,counters");
  query = workspaceId ? query.eq("workspace_id", workspaceId) : query.eq("user_id", userId);
  const { data, error } = await query;
  if (error) return {};
  return aggregateCollectorStats((data ?? []) as { connector_id: string; counters: unknown }[]);
}
