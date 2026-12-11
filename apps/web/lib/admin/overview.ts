import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type AdminChunkRow,
  type AdminGuestQuotaDay,
  type AdminOverview,
  type AdminSourceRow,
  type AdminWorkspaceRow,
  countBrainMemories,
  extractSourceDomains,
  type GuestQuotaRow,
  guestQuotaSinceIso,
  summarizeGuestQuota,
} from "@/lib/admin/overview-core";
import { countDistinctWorkspaceDocuments } from "@/lib/brand-brain";
import { resolveFreeChatDailyLimit } from "@/lib/central-rag/free-chat";
import { buildDefaultTierSettings, normalizePlanTier } from "@/lib/phase4/tiers";
import { JARVIS_BRAIN_KIND, JARVIS_BRAIN_SCOPE_KEY } from "@/lib/rail/brain-store";
import { supabaseAdmin } from "@/lib/supabase/server";

export type {
  AdminChunkFilter,
  AdminChunkRow,
  AdminGuestQuotaDay,
  AdminOverview,
  AdminSourceRow,
  AdminWorkspaceRow,
} from "@/lib/admin/overview-core";
export {
  ADMIN_CHUNK_FILTERS,
  chunkMatchesAdminFilter,
  countBrainMemories,
  extractSourceDomains,
  filterAdminChunks,
  guestQuotaSinceIso,
  isWeeklyDigestChunk,
  summarizeGuestQuota,
} from "@/lib/admin/overview-core";

/**
 * Owner-console overview loader (service-role reads).
 *
 * Every section is a real read. A failed section is reported in
 * `unavailable_sections` (its rows stay empty) instead of being fabricated
 * as zeroes, so the console can show an honest "unavailable" state per tab.
 * Pure types/helpers live in `overview-core.ts` (client-safe).
 */

const SOURCE_COLUMNS =
  "source_key,name,lane,health_status,last_http_status,last_new_item_at,consecutive_failures,last_checked_at,enabled,source_domain,source_tier,last_error";
const CHUNK_BASE_COLUMNS =
  "id,title,confidence_tier,source_count,sources,created_at,expires_at,cluster_key,lane,is_evergreen";

function toSourceRow(row: Record<string, unknown>): AdminSourceRow {
  return {
    source_key: String(row.source_key ?? ""),
    name: String(row.name ?? ""),
    lane: String(row.lane ?? ""),
    health_status: String(row.health_status ?? "unknown"),
    last_http_status: typeof row.last_http_status === "number" ? row.last_http_status : null,
    last_new_item_at: typeof row.last_new_item_at === "string" ? row.last_new_item_at : null,
    consecutive_failures:
      typeof row.consecutive_failures === "number" ? row.consecutive_failures : 0,
    last_checked_at: typeof row.last_checked_at === "string" ? row.last_checked_at : null,
    enabled: row.enabled !== false,
    source_domain: String(row.source_domain ?? ""),
    source_tier: typeof row.source_tier === "number" ? row.source_tier : 0,
    last_error: typeof row.last_error === "string" ? row.last_error : null,
  };
}

function toChunkRow(row: Record<string, unknown>): AdminChunkRow {
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    confidence_tier: String(row.confidence_tier ?? ""),
    source_count: typeof row.source_count === "number" ? row.source_count : 0,
    source_domains: extractSourceDomains(row.sources),
    created_at: typeof row.created_at === "string" ? row.created_at : null,
    expires_at: typeof row.expires_at === "string" ? row.expires_at : null,
    metadata: row.metadata ?? null,
    cluster_key: typeof row.cluster_key === "string" ? row.cluster_key : null,
    lane: typeof row.lane === "string" ? row.lane : null,
    is_evergreen: row.is_evergreen === true,
  };
}

async function loadChunks(db: SupabaseClient): Promise<AdminChunkRow[]> {
  const query = (columns: string) =>
    db
      .from("central_knowledge_chunks")
      .select(columns)
      .order("created_at", { ascending: false })
      .limit(100);
  // `metadata` exists on newer deployments; fall back to the base columns
  // (metadata reports as null) when the column is absent.
  const withMetadata = await query(`${CHUNK_BASE_COLUMNS},metadata`);
  if (!withMetadata.error) {
    return ((withMetadata.data ?? []) as unknown as Record<string, unknown>[]).map(toChunkRow);
  }
  const fallback = await query(CHUNK_BASE_COLUMNS);
  if (fallback.error) {
    throw new Error(`load central_knowledge_chunks: ${fallback.error.message}`);
  }
  return ((fallback.data ?? []) as unknown as Record<string, unknown>[]).map(toChunkRow);
}

async function loadWorkspaceActivationCounts(
  db: SupabaseClient,
  workspaceId: string,
): Promise<AdminWorkspaceRow["counts"]> {
  // The three counts are independent reads; run them together. Each keeps
  // its own failure state (null = unavailable, never a fabricated zero).
  const loadKnowledgeDocs = async (): Promise<number | null> => {
    try {
      const { data, error } = await db
        .from("workspace_knowledge_chunks")
        .select("source_type,source_name,source_url,metadata")
        .eq("workspace_id", workspaceId)
        .limit(5000);
      if (error) return null;
      return countDistinctWorkspaceDocuments(
        (data ?? []) as unknown as Parameters<typeof countDistinctWorkspaceDocuments>[0],
      );
    } catch {
      return null;
    }
  };
  const loadCompetitors = async (): Promise<number | null> => {
    try {
      const { count, error } = await db
        .from("competitors")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId);
      return !error && typeof count === "number" ? count : null;
    } catch {
      return null;
    }
  };
  const loadMemories = async (): Promise<number | null> => {
    try {
      const { data, error } = await db
        .from("ai_outputs")
        .select("payload")
        .eq("workspace_id", workspaceId)
        .eq("kind", JARVIS_BRAIN_KIND)
        .eq("scope_key", JARVIS_BRAIN_SCOPE_KEY)
        .maybeSingle();
      if (error) return null;
      return data ? countBrainMemories(data.payload) : 0;
    } catch {
      return null;
    }
  };
  const [knowledgeDocs, competitors, memories] = await Promise.all([
    loadKnowledgeDocs(),
    loadCompetitors(),
    loadMemories(),
  ]);
  return { knowledge_docs: knowledgeDocs, competitors, memories };
}

export async function loadAdminOverview(
  db: SupabaseClient = supabaseAdmin(),
  now: Date = new Date(),
): Promise<AdminOverview> {
  const unavailable: string[] = [];
  const quotaDailyCap = resolveFreeChatDailyLimit();

  let sources: AdminSourceRow[] = [];
  try {
    const { data, error } = await db
      .from("source_registry")
      .select(SOURCE_COLUMNS)
      .order("lane", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw new Error(`load source_registry: ${error.message}`);
    sources = ((data ?? []) as Record<string, unknown>[]).map(toSourceRow);
  } catch {
    unavailable.push("sources");
  }

  let chunks: AdminChunkRow[] = [];
  let chunksTotal: number | null = null;
  try {
    chunks = await loadChunks(db);
  } catch {
    unavailable.push("chunks");
  }
  try {
    const { count, error } = await db
      .from("central_knowledge_chunks")
      .select("id", { count: "exact", head: true });
    if (!error && typeof count === "number") chunksTotal = count;
  } catch {
    chunksTotal = null;
  }

  let guestQuota: AdminGuestQuotaDay[] = [];
  try {
    const { data, error } = await db
      .from("rail_guest_quota")
      .select("ip_hash,quota_day,used_count")
      .gte("quota_day", guestQuotaSinceIso(now, 14))
      .order("quota_day", { ascending: false })
      .limit(10000);
    if (error) throw new Error(`load rail_guest_quota: ${error.message}`);
    guestQuota = summarizeGuestQuota((data ?? []) as GuestQuotaRow[], quotaDailyCap);
  } catch {
    unavailable.push("guest_quota");
  }

  const workspaces: AdminWorkspaceRow[] = [];
  try {
    const { data: workspaceData, error: workspaceError } = await db
      .from("workspaces")
      .select("id,name,slug,owner_id,created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(200);
    if (workspaceError) throw new Error(`load workspaces: ${workspaceError.message}`);

    const { data: tierData, error: tierError } = await db
      .from("workspace_tier_settings")
      .select(
        "workspace_id,plan_tier,max_knowledge_files,daily_competitor_monitor,morning_brief_enabled,morning_brief_channel,white_label_brand,updated_at",
      );
    if (tierError) throw new Error(`load workspace_tier_settings: ${tierError.message}`);
    const tierByWorkspace = new Map(
      ((tierData ?? []) as Record<string, unknown>[]).map((row) => [
        String(row.workspace_id ?? ""),
        row,
      ]),
    );

    const built = await Promise.all(
      ((workspaceData ?? []) as Record<string, unknown>[]).map(async (raw) => {
        const id = String(raw.id ?? "");
        if (!id) return null;
        const tierRow = tierByWorkspace.get(id);
        const planTier = normalizePlanTier(tierRow?.plan_tier) ?? "free";
        const defaults = buildDefaultTierSettings(id, planTier);
        const counts = await loadWorkspaceActivationCounts(db, id);
        return {
          id,
          name: String(raw.name ?? ""),
          slug: String(raw.slug ?? ""),
          owner_id: String(raw.owner_id ?? ""),
          created_at: typeof raw.created_at === "string" ? raw.created_at : null,
          plan_tier: planTier,
          max_knowledge_files:
            typeof tierRow?.max_knowledge_files === "number"
              ? tierRow.max_knowledge_files
              : defaults.max_knowledge_files,
          daily_competitor_monitor:
            typeof tierRow?.daily_competitor_monitor === "boolean"
              ? tierRow.daily_competitor_monitor
              : defaults.daily_competitor_monitor,
          morning_brief_enabled:
            typeof tierRow?.morning_brief_enabled === "boolean"
              ? tierRow.morning_brief_enabled
              : defaults.morning_brief_enabled,
          morning_brief_channel:
            typeof tierRow?.morning_brief_channel === "string"
              ? tierRow.morning_brief_channel
              : defaults.morning_brief_channel,
          white_label_brand:
            typeof tierRow?.white_label_brand === "string" ? tierRow.white_label_brand : null,
          tier_updated_at: typeof tierRow?.updated_at === "string" ? tierRow.updated_at : null,
          counts,
        } satisfies AdminWorkspaceRow;
      }),
    );
    workspaces.push(...built.filter((row): row is AdminWorkspaceRow => row !== null));
  } catch {
    unavailable.push("workspaces");
  }

  const quotaUnavailable = unavailable.includes("guest_quota");
  return {
    generated_at: now.toISOString(),
    unavailable_sections: unavailable,
    quota_daily_cap: quotaDailyCap,
    counts: {
      sources: unavailable.includes("sources") ? null : sources.length,
      sources_healthy: unavailable.includes("sources")
        ? null
        : sources.filter((source) => source.health_status === "ok").length,
      chunks_total: chunksTotal,
      chunks_recent: unavailable.includes("chunks") ? null : chunks.length,
      workspaces: unavailable.includes("workspaces") ? null : workspaces.length,
      guest_requests_14d: quotaUnavailable
        ? null
        : guestQuota.reduce((sum, day) => sum + day.total_requests, 0),
      guest_days_14d: quotaUnavailable
        ? null
        : guestQuota.reduce((sum, day) => sum + day.unique_guests, 0),
      ips_at_cap_14d: quotaUnavailable
        ? null
        : guestQuota.reduce((sum, day) => sum + day.ips_at_cap, 0),
    },
    sources,
    chunks,
    guest_quota: guestQuota,
    workspaces,
  };
}
