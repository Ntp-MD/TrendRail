import "server-only";

import { itemsTable } from "@/lib/data/read-tables";
import { topTerms } from "@/lib/data/top-terms";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Item, Profile } from "@/lib/types";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export { topTerms } from "@/lib/data/top-terms";

export type Summary = {
  q: string;
  scopeDays: number;
  total: number;
  items: Item[];
  bySource: Record<string, number>;
  keywords: number;
  metrics: { views: number; plays: number; likes: number };
  sampleSize: number;
  sampled: boolean;
  topTerms: [string, number][];
  profiles: Profile[];
};

/** PostgREST caps a response at 1,000 rows; page through so totals are not sampled. */
const SUMMARY_PAGE_SIZE = 1000;
const SAMPLE_SIZE = 3000;

type SummaryRow = {
  keyword: string;
  source: string;
  metric: string | null;
  score: number | string | null;
  views: number | string | null;
};

export type SummaryScope = {
  /** Single keyword filter (search box). */
  q?: string;
  /** Profile/client keyword set; ignored when q is set. */
  keywords?: string[];
  /** 7 / 30 / 0 (all time), counted from created_at. */
  days?: number;
  /** Shift the window back by this many days (for period-over-period comparisons). */
  offsetDays?: number;
  /** Public share pages pass the workspace explicitly; normal pages use the request cookie. */
  workspaceId?: string | null;
};

export async function getSummary(scope: SummaryScope = {}): Promise<Summary> {
  const db = supabaseAdmin();
  const workspaceId =
    scope.workspaceId === undefined ? await activeWorkspaceId() : scope.workspaceId;
  const q = (scope.q ?? "").trim();
  const keywordScope = (scope.keywords ?? []).map((word) => word.trim()).filter(Boolean);
  const days = Number(scope.days) || 0;
  const offsetDays = Math.max(0, Number(scope.offsetDays) || 0);
  const since =
    days > 0 ? new Date(Date.now() - (days + offsetDays) * 86_400_000).toISOString() : null;
  const until =
    days > 0 && offsetDays > 0
      ? new Date(Date.now() - offsetDays * 86_400_000).toISOString()
      : null;

  let countQuery = db
    .from(itemsTable())
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .is("archived_at", null);
  if (q) countQuery = countQuery.eq("keyword", q);
  else if (keywordScope.length) countQuery = countQuery.in("keyword", keywordScope);
  if (since) countQuery = countQuery.gte("created_at", since);
  if (until) countQuery = countQuery.lt("created_at", until);
  if (workspaceId) countQuery = countQuery.eq("workspace_id", workspaceId);

  const profilePromise =
    appVariant() === "live"
      ? Promise.resolve({ data: [] as Profile[], error: null })
      : (() => {
          let query = db.from("profiles").select("id,name,keywords,sources").order("name");
          if (workspaceId) query = query.eq("workspace_id", workspaceId);
          return query;
        })();

  const [{ count, error: countError }, profileRes] = await Promise.all([
    countQuery,
    profilePromise,
  ]);
  if (countError) throw new Error(`items count: ${countError.message}`);
  if (profileRes.error) throw new Error(`profiles: ${profileRes.error.message}`);

  const items: Item[] = [];
  for (let from = 0; from < SAMPLE_SIZE; from += SUMMARY_PAGE_SIZE) {
    const to = Math.min(from + SUMMARY_PAGE_SIZE, SAMPLE_SIZE) - 1;
    let sampleQuery = db
      .from(itemsTable())
      .select("*")
      .is("deleted_at", null)
      .is("archived_at", null)
      .order("score", { ascending: false })
      .order("id")
      .range(from, to);
    if (q) sampleQuery = sampleQuery.eq("keyword", q);
    else if (keywordScope.length) sampleQuery = sampleQuery.in("keyword", keywordScope);
    if (since) sampleQuery = sampleQuery.gte("created_at", since);
    if (until) sampleQuery = sampleQuery.lt("created_at", until);
    if (workspaceId) sampleQuery = sampleQuery.eq("workspace_id", workspaceId);
    const { data, error } = await sampleQuery;
    if (error) throw new Error(`items: ${error.message}`);
    items.push(...((data ?? []) as Item[]));
    if ((data?.length ?? 0) < to - from + 1) break;
  }

  const rows: SummaryRow[] = [];
  for (let from = 0; ; from += SUMMARY_PAGE_SIZE) {
    let pageQuery = db
      .from(itemsTable())
      .select("keyword,source,metric,score,views")
      .is("deleted_at", null)
      .is("archived_at", null)
      .order("id")
      .range(from, from + SUMMARY_PAGE_SIZE - 1);
    if (q) pageQuery = pageQuery.eq("keyword", q);
    else if (keywordScope.length) pageQuery = pageQuery.in("keyword", keywordScope);
    if (since) pageQuery = pageQuery.gte("created_at", since);
    if (until) pageQuery = pageQuery.lt("created_at", until);
    if (workspaceId) pageQuery = pageQuery.eq("workspace_id", workspaceId);
    const { data, error } = await pageQuery;
    if (error) throw new Error(`items summary: ${error.message}`);
    rows.push(...((data ?? []) as SummaryRow[]));
    if ((data?.length ?? 0) < SUMMARY_PAGE_SIZE) break;
  }

  const bySource: Record<string, number> = {};
  const keywords = new Set<string>();
  const metrics = { views: 0, plays: 0, likes: 0 };
  for (const row of rows) {
    const views = Number(row.views) || 0;
    bySource[row.source] = (bySource[row.source] ?? 0) + 1;
    if (row.keyword) keywords.add(row.keyword);
    if (row.metric === "views") metrics.views += views;
    else if (row.metric === "plays") metrics.plays += views;
    else if (row.metric === "likes") metrics.likes += views;
  }

  return {
    q,
    total: count ?? rows.length,
    scopeDays: days,
    items,
    bySource,
    keywords: keywords.size,
    metrics,
    sampleSize: items.length,
    sampled: (count ?? rows.length) > items.length,
    topTerms: topTerms(items),
    profiles: (profileRes.data ?? []) as Profile[],
  };
}

export async function listProfiles(): Promise<Profile[]> {
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin().from("profiles").select("id,name,keywords,sources").order("name");
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query;
  if (error) throw new Error(`profiles: ${error.message}`);
  return (data ?? []) as Profile[];
}

export const SOURCE_LABELS: Record<string, string> = {
  youtube: "YouTube",
  gnews: "Google News",
  tiktok: "TikTok",
  facebook: "Facebook",
  fbads: "FB Ads",
  ttads: "TikTok Ads",
  gdelt: "GDELT",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

export function scoreBand(score: number): { label: string; cls: string } {
  if (score >= 500000) return { label: "ร้อน", cls: "hot" };
  if (score >= 100000) return { label: "กำลังมา", cls: "rising" };
  return { label: "ปกติ", cls: "steady" };
}
