import "server-only";

import { itemsTable } from "@/lib/data/read-tables";
import { topTerms } from "@/lib/data/top-terms";
import { MOCK_ITEMS, MOCK_PROFILES } from "@/lib/mock/fixtures";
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

/** Build a full Summary from fixtures for the mockup (no Supabase). */
function mockSummary(scope: SummaryScope): Summary {
  const items: Item[] = MOCK_ITEMS.map((item) => ({ ...item }));
  const bySource: Record<string, number> = {};
  const metrics = { views: 0, plays: 0, likes: 0 };
  for (const item of items) {
    bySource[item.source] = (bySource[item.source] ?? 0) + 1;
    const views = Number(item.views) || 0;
    if (item.metric === "views") metrics.views += views;
    else if (item.metric === "plays") metrics.plays += views;
    else if (item.metric === "likes") metrics.likes += views;
  }
  const keywords = new Set(items.map((item) => item.keyword).filter(Boolean));
  return {
    q: scope.q ?? "",
    scopeDays: Number(scope.days) || 0,
    total: items.length,
    items,
    bySource,
    keywords: keywords.size,
    metrics,
    sampleSize: items.length,
    sampled: false,
    topTerms: topTerms(items),
    profiles: MOCK_PROFILES.map((profile, index) => ({
      id: `mock-profile-${index + 1}`,
      name: profile.name,
      keywords: profile.keywords,
      sources: profile.sources,
    })) as Profile[],
  };
}

export async function getSummary(scope: SummaryScope = {}): Promise<Summary> {
  // Mockup: build the whole summary from fixtures, no Supabase.
  if (appVariant() === "mockup") return mockSummary(scope);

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
      .select("keyword,title,body,source,metric,score,views")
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
    items.push(...((data ?? []) as unknown as Item[]));
    if ((data?.length ?? 0) < to - from + 1) break;
  }

  // bySource / metrics / keywords come from the already-fetched sample (bounded to
  // SAMPLE_SIZE) rather than a second unbounded paging loop over every row. The exact total
  // still comes from the count query above; when the result is sampled the per-source and
  // metric figures describe the sample, which the UI already flags via `sampled`.
  const bySource: Record<string, number> = {};
  const keywords = new Set<string>();
  const metrics = { views: 0, plays: 0, likes: 0 };
  for (const item of items) {
    if (item.source) bySource[item.source] = (bySource[item.source] ?? 0) + 1;
    if (item.keyword) keywords.add(item.keyword);
    const views = Number(item.views) || 0;
    if (item.metric === "views") metrics.views += views;
    else if (item.metric === "plays") metrics.plays += views;
    else if (item.metric === "likes") metrics.likes += views;
  }

  return {
    q,
    total: count ?? items.length,
    scopeDays: days,
    items,
    bySource,
    keywords: keywords.size,
    metrics,
    sampleSize: items.length,
    sampled: (count ?? items.length) > items.length,
    topTerms: topTerms(items),
    profiles: (profileRes.data ?? []) as Profile[],
  };
}

export async function listProfiles(): Promise<Profile[]> {
  // Mockup: serve fixture profiles, no Supabase.
  if (appVariant() === "mockup") {
    return MOCK_PROFILES.map((profile, index) => ({
      id: `mock-profile-${index + 1}`,
      name: profile.name,
      keywords: profile.keywords,
      sources: profile.sources,
    })) as Profile[];
  }
  const workspaceId = await activeWorkspaceId();
  let query = supabaseAdmin().from("profiles").select("id,name,keywords,sources").order("name");
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query;
  if (error) throw new Error(`profiles: ${error.message}`);
  return (data ?? []) as Profile[];
}

export { SOURCE_LABELS, sourceLabel } from "@/lib/data/sources";

export function scoreBand(score: number): { label: string; cls: string } {
  if (score >= 500000) return { label: "ร้อน", cls: "hot" };
  if (score >= 100000) return { label: "กำลังมา", cls: "rising" };
  return { label: "ปกติ", cls: "steady" };
}
