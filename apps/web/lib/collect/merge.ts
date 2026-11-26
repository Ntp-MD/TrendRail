import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

import { canonicalUrl, nearDup, normTitle, titleTrigrams } from "./dedup";
import type { CollectedItem } from "./sources";

/**
 * Items dedup + persistence ported from `backend/services/items.py:merge_items` and
 * `db._save_items`. Applies the same three dedup layers inside one keyword — canonical
 * URL, normalized title, and near-duplicate title trigrams (organic sources only) — then
 * upserts survivors with the same workspace-scoped conflict key.
 *
 * Runs inside a Vercel function via `after()`, so it talks to Supabase directly with the
 * service-role client instead of the local `db.py` HTTP path.
 */

// Same title = same content for organic sources; ads may reuse copy so they skip title dedup.
const ORGANIC_SOURCES = new Set(["youtube", "gnews", "web", "google_trends", "wikipedia", "tiktok"]);

export type MergeResult = { added: number; duplicates: number; errors: string[] };

type ExistingItem = {
  canonical_url: string;
  source: string;
  title: string;
};

/** Resolve the upsert conflict key: workspace-scoped when a workspace is active. */
function itemsConflictKey(workspaceId: string | null): string {
  return workspaceId
    ? "workspace_id,keyword_key,canonical_url"
    : "user_id,keyword_key,canonical_url";
}

/**
 * Dedup `newItems` against what is already stored for `keyword`, then upsert survivors.
 * `workspaceId` is passed in explicitly (captured before `after()`), because this runs
 * outside request context and cannot read cookies. Returns (added, duplicates, errors).
 */
export async function mergeItems(
  newItems: CollectedItem[],
  keyword: string,
  workspaceId: string | null,
  ownerId: string,
): Promise<MergeResult> {
  const errors: string[] = [];
  const client = supabaseAdmin();

  // Load every stored item for this keyword — active, archived and trashed — to build the
  // dedup sets. A re-collected URL must count as a duplicate even when the owner archived or
  // trashed it, otherwise the conflict upsert would resurrect a row they removed. The Python
  // path also prunes items older than the window here; the inline collector only ever adds,
  // so pruning stays with the existing retention path.
  let query = client
    .from("items")
    .select("canonical_url,source,title")
    .eq("keyword", keyword)
    .limit(2000);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data: existingRows, error: loadError } = await query;
  if (loadError) {
    return { added: 0, duplicates: 0, errors: [`load existing: ${loadError.message}`] };
  }
  const existing = (existingRows ?? []) as ExistingItem[];

  const knownUrls = new Set(
    existing.map((item) => canonicalUrl(item.canonical_url || "")).filter(Boolean),
  );
  const knownTitles = new Set<string>();
  const titlePools = new Map<string, Set<string>[]>();
  for (const item of existing) {
    if (!ORGANIC_SOURCES.has(item.source)) continue;
    const norm = normTitle(item.title ?? "");
    if (!norm) continue;
    knownTitles.add(`${item.source}\u0000${norm}`);
    const pool = titlePools.get(item.source) ?? [];
    pool.push(titleTrigrams(norm));
    titlePools.set(item.source, pool);
  }

  const survivors: CollectedItem[] = [];
  let duplicates = 0;
  for (const item of newItems) {
    const urlKey = canonicalUrl(item.url || "");
    if (!urlKey || knownUrls.has(urlKey)) {
      duplicates++;
      continue;
    }
    const norm = ORGANIC_SOURCES.has(item.source) ? normTitle(item.title ?? "") : "";
    if (norm && knownTitles.has(`${item.source}\u0000${norm}`)) {
      duplicates++;
      continue;
    }
    if (norm && nearDup(norm, titlePools.get(item.source) ?? [])) {
      duplicates++;
      continue;
    }
    knownUrls.add(urlKey);
    if (norm) {
      knownTitles.add(`${item.source}\u0000${norm}`);
      const pool = titlePools.get(item.source) ?? [];
      pool.push(titleTrigrams(norm));
      titlePools.set(item.source, pool);
    }
    survivors.push({ ...item, canonical_url: urlKey });
  }

  if (!survivors.length) return { added: 0, duplicates, errors };

  const rows = survivors.map((item) => itemRow(item, keyword, workspaceId, ownerId));
  const onConflict = itemsConflictKey(workspaceId);
  // Ignore conflicts instead of merging: a concurrent or unlisted row (e.g. an archived one
  // outside the dedup window) keeps its archive/trash state and its user-edited title/body.
  const { data: inserted, error: upsertError } = await client
    .from("items")
    .upsert(rows, { onConflict, ignoreDuplicates: true })
    .select("id");
  if (upsertError) {
    errors.push(`upsert: ${upsertError.message}`);
    return { added: 0, duplicates, errors };
  }
  const added = Array.isArray(inserted) ? inserted.length : rows.length;
  return { added, duplicates: duplicates + (rows.length - added), errors };
}

/** Shape one collected item into the `items` table row (mirrors `db._item_row`). */
function itemRow(
  item: CollectedItem,
  keyword: string,
  workspaceId: string | null,
  ownerId: string,
) {
  const canonical = item.canonical_url || canonicalUrl(item.url || "") || item.url;
  // Keep in sync with the items_metric_check constraint and db.METRICS ("none" -> null).
  const metric = ["views", "plays", "likes"].includes(item.metric) ? item.metric : null;
  const created =
    item.created_at && !Number.isNaN(Date.parse(item.created_at))
      ? new Date(item.created_at).toISOString()
      : undefined;
  const published =
    item.published && !Number.isNaN(Date.parse(item.published))
      ? new Date(item.published).toISOString()
      : null;
  return {
    // items.user_id is NOT NULL; the workspace owner owns the row (mirrors db._item_row).
    user_id: ownerId,
    ...(workspaceId ? { workspace_id: workspaceId } : {}),
    keyword,
    source: item.source,
    url: item.url,
    canonical_url: canonical,
    title: (item.title ?? "").slice(0, 500),
    body: (item.body ?? "").slice(0, 2000),
    author: (item.author ?? "").slice(0, 200),
    channel_url: (item.channel_url ?? "").slice(0, 500),
    score: Math.max(0, Math.trunc(item.score || 0)),
    metric,
    views:
      item.views === null || item.views === undefined ? null : Math.max(0, Math.trunc(item.views)),
    published,
    asset_path: item.asset || null,
    created_label: (item.created ?? "").slice(0, 100) || null,
    ...(created ? { created_at: created } : {}),
    updated_at: new Date().toISOString(),
    archived_at: null,
    deleted_at: null,
  };
}
