import "server-only";

import { aggregateCollectorStats, type SourceStats } from "@/lib/data/collector-stats";
import { itemsTable, sourceStatusTable } from "@/lib/data/read-tables";
import {
  MOCK_ARCHIVE,
  MOCK_COLLECTOR_STATS,
  MOCK_ITEMS,
  MOCK_SOURCE_STATUS,
  MOCK_TRASH,
} from "@/lib/mock/fixtures";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Item } from "@/lib/types";
import { appVariant, isWritable } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

/** Columns the list/table renders; `body` is only read by the editor detail page. */
const ITEM_LIST_COLUMNS =
  "id,keyword,source,url,canonical_url,title,author,channel_url,score,metric,views,published,asset_path,archived_at,deleted_at,created_at,updated_at";

export type ItemState = "active" | "archived" | "trash";
export type SortKey = "score" | "published" | "created_at" | "source" | "title";

export type ItemQuery = {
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

/** Filter/paginate fixture items for the mockup (no Supabase). */
function mockQueryItems({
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
}: ItemQuery): { items: Item[]; total: number; page: number; pages: number } {
  const pool =
    state === "archived"
      ? MOCK_ARCHIVE
      : state === "trash"
        ? MOCK_TRASH
        : MOCK_ITEMS.filter((item) => !item.deleted_at && !item.archived_at);

  const term = q.toLowerCase();
  const since = Date.parse(savedSince);
  const filtered = pool.filter((item) => {
    if (source && item.source !== source) return false;
    if (keyword ? item.keyword !== keyword : keywords.length && !keywords.includes(item.keyword))
      return false;
    if (savedSince && !(Date.parse(item.created_at) >= since)) return false;
    if (from && (item.published || "") < from) return false;
    if (to && (item.published || "") > to) return false;
    if (
      term &&
      !`${item.title} ${item.body} ${item.source} ${item.author}`.toLowerCase().includes(term)
    )
      return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "published" || sort === "created_at") {
      return (Date.parse(a[sort] || "") || 0) - (Date.parse(b[sort] || "") || 0);
    }
    if (sort === "title") return a.title.localeCompare(b.title);
    if (sort === "source") return a.source.localeCompare(b.source);
    return (Number(a.score) || 0) - (Number(b.score) || 0);
  });
  if (dir === "desc") sorted.reverse();

  const total = sorted.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const offset = (page - 1) * pageSize;
  return {
    items: sorted.slice(offset, offset + pageSize),
    total,
    page,
    pages,
  };
}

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
  workspaceId: explicitWorkspaceId,
}: ItemQuery): Promise<{ items: Item[]; total: number; page: number; pages: number }> {
  // Mockup: filter/paginate fixture items, no Supabase.
  if (appVariant() === "mockup")
    return mockQueryItems({
      state,
      q,
      keyword,
      keywords,
      source,
      sort,
      dir,
      page,
      pageSize,
      from,
      savedSince,
      to,
    });

  let query = supabaseAdmin().from(itemsTable()).select(ITEM_LIST_COLUMNS, { count: "exact" });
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
    const term = q.replace(/[,%]/g, " ").trim();
    if (term) {
      query = query.or(
        `title.ilike.%${term}%,body.ilike.%${term}%,source.ilike.%${term}%,author.ilike.%${term}%`,
      );
    }
  }
  if (savedSince) query = query.gte("created_at", savedSince);
  if (from) query = query.gte("published", from);
  if (to) query = query.lte("published", `${to}T23:59:59`);

  const offset = (page - 1) * pageSize;
  let ordered = query.order(sort, { ascending: dir === "asc", nullsFirst: false });
  // Many organic/news rows have no Reach; without a tiebreak the page order is arbitrary.
  if (sort === "score") {
    ordered = ordered.order("published", { ascending: false, nullsFirst: false });
  }
  const { data, error, count } = await ordered.range(offset, offset + pageSize - 1);

  if (error) throw new Error(`items: ${error.message}`);
  const total = count ?? 0;
  // List rows omit `body` (ITEM_LIST_COLUMNS); nothing on the list/table renders it.
  return {
    items: (data ?? []) as unknown as Item[],
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export const KNOWN_SOURCES = ["youtube", "gnews", "tiktok", "facebook", "fbads", "ttads"] as const;

export async function countArchived(): Promise<{
  total: number;
  bySource: Record<string, number>;
}> {
  // Mockup: derive counts from fixtures, no Supabase.
  if (appVariant() === "mockup") {
    const bySource: Record<string, number> = {};
    for (const item of MOCK_ARCHIVE) {
      if (item.source) bySource[item.source] = (bySource[item.source] ?? 0) + 1;
    }
    return { total: MOCK_ARCHIVE.length, bySource };
  }
  const db = supabaseAdmin();
  const workspaceId = await activeWorkspaceId();
  const archived = () => {
    let query = db
      .from(itemsTable())
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null)
      .not("archived_at", "is", null);
    if (workspaceId) query = query.eq("workspace_id", workspaceId);
    return query;
  };

  // One round-trip per source, but issued concurrently (a single grouped query isn't in the
  // typed client), so wall-clock is one query, not seven.
  const [total, ...counts] = await Promise.all([
    archived(),
    ...KNOWN_SOURCES.map((source) => archived().eq("source", source)),
  ]);
  const firstError = [total, ...counts].find((res) => res.error)?.error;
  if (firstError) throw new Error(`archive: ${firstError.message}`);

  const bySource: Record<string, number> = {};
  KNOWN_SOURCES.forEach((source, index) => {
    const count = counts[index].count ?? 0;
    if (count > 0) bySource[source] = count;
  });
  return { total: total.count ?? 0, bySource };
}

export async function getItem(id: string): Promise<Item | null> {
  // Mockup: look up fixtures, no Supabase.
  if (appVariant() === "mockup") {
    return [...MOCK_ITEMS, ...MOCK_ARCHIVE, ...MOCK_TRASH].find((item) => item.id === id) ?? null;
  }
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
  // Mockup: serve fixture per-source health, no Supabase.
  if (appVariant() === "mockup") return MOCK_SOURCE_STATUS;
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
  // Mockup: serve fixture collector stats, no Supabase.
  if (appVariant() === "mockup") return MOCK_COLLECTOR_STATS;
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
