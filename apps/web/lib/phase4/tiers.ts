/**
 * Tiered monetization and agency controls (Phase 4.3).
 *
 * `TIER_ENTITLEMENTS` is the single source of truth for what each plan
 * (`free` / `pro` / `agency`) may use: knowledge-file caps (`-1` =
 * unlimited), manual vs daily competitor monitoring, Morning Brief,
 * multi-workspace isolation, white-label branding, and MCP/API access.
 * `checkWorkspaceEntitlement(tier, feature, currentCount?)` answers every
 * gate from that table. Workspace settings persist in
 * `public.workspace_tier_settings` (Phase 4 migration); the store helpers
 * here always scope reads and writes to exactly one `workspace_id`, so a
 * caller can never read or mutate another workspace's tier row. Production
 * uses the service-role Supabase client; offline tests inject a fake one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

export const PLAN_TIERS = ["free", "pro", "agency"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const MORNING_BRIEF_CHANNELS = ["email", "line", "both", "off"] as const;
export type MorningBriefChannel = (typeof MORNING_BRIEF_CHANNELS)[number];

export type TierEntitlements = {
  tier: PlanTier;
  planTier: PlanTier;
  plan_tier: PlanTier;
  maxKnowledgeFiles: number;
  max_knowledge_files: number;
  maxWorkspaces: number;
  max_workspaces: number;
  competitorMonitorMode: "manual" | "daily";
  dailyCompetitorMonitor: boolean;
  daily_competitor_monitor: boolean;
  manualCompetitorCheck: boolean;
  manual_competitor_check: boolean;
  morningBrief: boolean;
  morning_brief: boolean;
  morningBriefEnabled: boolean;
  multiWorkspace: boolean;
  multi_workspace: boolean;
  multiWorkspaceIsolation: boolean;
  whiteLabel: boolean;
  white_label: boolean;
  whiteLabelBrand: boolean;
  white_label_brand: boolean;
  mcpApiAccess: boolean;
  mcp_api_access: boolean;
  mcpApi: boolean;
  apiAccess: boolean;
};

export const TIER_ENTITLEMENTS: Record<PlanTier, TierEntitlements> = {
  free: {
    tier: "free",
    planTier: "free",
    plan_tier: "free",
    maxKnowledgeFiles: 5,
    max_knowledge_files: 5,
    maxWorkspaces: 1,
    max_workspaces: 1,
    competitorMonitorMode: "manual",
    dailyCompetitorMonitor: false,
    daily_competitor_monitor: false,
    manualCompetitorCheck: true,
    manual_competitor_check: true,
    morningBrief: false,
    morning_brief: false,
    morningBriefEnabled: false,
    multiWorkspace: false,
    multi_workspace: false,
    multiWorkspaceIsolation: false,
    whiteLabel: false,
    white_label: false,
    whiteLabelBrand: false,
    white_label_brand: false,
    mcpApiAccess: false,
    mcp_api_access: false,
    mcpApi: false,
    apiAccess: false,
  },
  pro: {
    tier: "pro",
    planTier: "pro",
    plan_tier: "pro",
    maxKnowledgeFiles: -1,
    max_knowledge_files: -1,
    maxWorkspaces: 1,
    max_workspaces: 1,
    competitorMonitorMode: "daily",
    dailyCompetitorMonitor: true,
    daily_competitor_monitor: true,
    manualCompetitorCheck: true,
    manual_competitor_check: true,
    morningBrief: true,
    morning_brief: true,
    morningBriefEnabled: true,
    multiWorkspace: false,
    multi_workspace: false,
    multiWorkspaceIsolation: false,
    whiteLabel: false,
    white_label: false,
    whiteLabelBrand: false,
    white_label_brand: false,
    mcpApiAccess: false,
    mcp_api_access: false,
    mcpApi: false,
    apiAccess: false,
  },
  agency: {
    tier: "agency",
    planTier: "agency",
    plan_tier: "agency",
    maxKnowledgeFiles: -1,
    max_knowledge_files: -1,
    maxWorkspaces: -1,
    max_workspaces: -1,
    competitorMonitorMode: "daily",
    dailyCompetitorMonitor: true,
    daily_competitor_monitor: true,
    manualCompetitorCheck: true,
    manual_competitor_check: true,
    morningBrief: true,
    morning_brief: true,
    morningBriefEnabled: true,
    multiWorkspace: true,
    multi_workspace: true,
    multiWorkspaceIsolation: true,
    whiteLabel: true,
    white_label: true,
    whiteLabelBrand: true,
    white_label_brand: true,
    mcpApiAccess: true,
    mcp_api_access: true,
    mcpApi: true,
    apiAccess: true,
  },
};

export type TierFeature =
  | "max_knowledge_files"
  | "max_workspaces"
  | "daily_competitor_monitor"
  | "manual_competitor_check"
  | "morning_brief"
  | "multi_workspace"
  | "white_label"
  | "mcp_api_access";

export type EntitlementCheck = {
  allowed: boolean;
  entitled: boolean;
  limit: number;
  reason?: string;
  tier: PlanTier;
  planTier: PlanTier;
  feature: TierFeature | string;
};

export type WorkspaceTierSettingsRow = {
  workspace_id: string;
  plan_tier: PlanTier;
  morning_brief_enabled: boolean;
  morning_brief_channel: MorningBriefChannel;
  white_label_brand: string | null;
  max_knowledge_files: number;
  daily_competitor_monitor: boolean;
  updated_at?: string;
  [key: string]: unknown;
};

export type WorkspaceTierSettingsView = WorkspaceTierSettingsRow & {
  workspaceId: string;
  planTier: PlanTier;
  morningBriefEnabled: boolean;
  morningBriefChannel: MorningBriefChannel;
  whiteLabelBrand: string | null;
  maxKnowledgeFiles: number;
  dailyCompetitorMonitor: boolean;
};

export type TierSettingsPatch = Partial<
  Omit<WorkspaceTierSettingsRow, "workspace_id" | "updated_at">
>;

export type SanitizeTierPatchResult =
  | { ok: true; patch: TierSettingsPatch; effectiveTier: PlanTier }
  | { ok: false; code: string; reason: string; effectiveTier: PlanTier };

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizePlanTier(value: unknown): PlanTier | null {
  const tier = cleanString(value).toLowerCase();
  return (PLAN_TIERS as readonly string[]).includes(tier) ? (tier as PlanTier) : null;
}

export function isPlanTier(value: unknown): value is PlanTier {
  return normalizePlanTier(value) !== null;
}

/** Entitlements for a tier; unknown tiers fall back to `free` (fail closed). */
export function getTierEntitlements(tier: unknown): TierEntitlements {
  return TIER_ENTITLEMENTS[normalizePlanTier(tier) ?? "free"];
}

const FEATURE_ALIASES: Record<string, TierFeature> = {
  max_knowledge_files: "max_knowledge_files",
  maxknowledgefiles: "max_knowledge_files",
  knowledge_files: "max_knowledge_files",
  knowledgefiles: "max_knowledge_files",
  max_knowledge_file: "max_knowledge_files",
  files: "max_knowledge_files",
  max_workspaces: "max_workspaces",
  maxworkspaces: "max_workspaces",
  workspaces: "max_workspaces",
  workspace_count: "max_workspaces",
  daily_competitor_monitor: "daily_competitor_monitor",
  dailycompetitormonitor: "daily_competitor_monitor",
  daily_monitor: "daily_competitor_monitor",
  dailycompetitormonitoring: "daily_competitor_monitor",
  competitor_monitor: "daily_competitor_monitor",
  competitor_daily_monitor: "daily_competitor_monitor",
  manual_competitor_check: "manual_competitor_check",
  manualcompetitorcheck: "manual_competitor_check",
  manual_check: "manual_competitor_check",
  morning_brief: "morning_brief",
  morningbrief: "morning_brief",
  morning_brief_enabled: "morning_brief",
  multi_workspace: "multi_workspace",
  multiworkspace: "multi_workspace",
  multi_workspace_isolation: "multi_workspace",
  white_label: "white_label",
  whitelabel: "white_label",
  white_label_brand: "white_label",
  whitelabelbrand: "white_label",
  white_labeling: "white_label",
  mcp_api_access: "mcp_api_access",
  mcpapiaccess: "mcp_api_access",
  mcp_api: "mcp_api_access",
  mcpapi: "mcp_api_access",
  mcp: "mcp_api_access",
  api_access: "mcp_api_access",
  apiaccess: "mcp_api_access",
};

export function normalizeTierFeature(feature: unknown): TierFeature | null {
  const key = cleanString(feature)
    .toLowerCase()
    .replace(/[-\s/]+/g, "_");
  return FEATURE_ALIASES[key] ?? FEATURE_ALIASES[key.replace(/_/g, "")] ?? null;
}

const REQUIRED_TIER_BY_FEATURE: Partial<Record<TierFeature, PlanTier>> = {
  daily_competitor_monitor: "pro",
  morning_brief: "pro",
  white_label: "agency",
  mcp_api_access: "agency",
  multi_workspace: "agency",
};

/**
 * Gate a feature for a tier. Count features (`max_knowledge_files`,
 * `max_workspaces`) compare `currentCount` against the tier limit
 * (`-1` = unlimited); boolean features return `limit: -1` when entitled
 * and `limit: 0` with a `reason` naming the required tier otherwise.
 */
export function checkWorkspaceEntitlement(
  tier: unknown,
  feature: unknown,
  currentCount?: number,
): EntitlementCheck {
  const normalizedFeature = normalizeTierFeature(feature);
  const planTier = normalizePlanTier(tier) ?? "free";
  const entitlements = TIER_ENTITLEMENTS[planTier];
  if (!normalizedFeature) {
    return {
      allowed: false,
      entitled: false,
      limit: 0,
      reason: `unknown tier feature: ${cleanString(feature) || "missing"}`,
      tier: planTier,
      planTier,
      feature: cleanString(feature),
    };
  }
  const base = { tier: planTier, planTier, feature: normalizedFeature };

  if (normalizedFeature === "max_knowledge_files" || normalizedFeature === "max_workspaces") {
    const limit =
      normalizedFeature === "max_knowledge_files"
        ? entitlements.max_knowledge_files
        : entitlements.max_workspaces;
    if (limit === -1) return { ...base, allowed: true, entitled: true, limit };
    const count =
      typeof currentCount === "number" && Number.isFinite(currentCount)
        ? Math.floor(currentCount)
        : undefined;
    if (count === undefined || count < limit) {
      return { ...base, allowed: true, entitled: true, limit };
    }
    return {
      ...base,
      allowed: false,
      entitled: true,
      limit,
      reason: `${normalizedFeature} limit ${limit} reached for ${planTier} tier`,
    };
  }

  const entitledByFeature: Record<
    Exclude<TierFeature, "max_knowledge_files" | "max_workspaces">,
    boolean
  > = {
    daily_competitor_monitor: entitlements.daily_competitor_monitor,
    manual_competitor_check: entitlements.manual_competitor_check,
    morning_brief: entitlements.morningBrief,
    multi_workspace: entitlements.multiWorkspace,
    white_label: entitlements.whiteLabel,
    mcp_api_access: entitlements.mcpApiAccess,
  };
  const entitled = entitledByFeature[normalizedFeature];
  if (entitled) return { ...base, allowed: true, entitled: true, limit: -1 };
  const required = REQUIRED_TIER_BY_FEATURE[normalizedFeature] ?? "pro";
  return {
    ...base,
    allowed: false,
    entitled: false,
    limit: 0,
    reason: `${normalizedFeature} requires ${required} tier`,
  };
}

export function isTierFeatureEntitled(tier: unknown, feature: unknown): boolean {
  return checkWorkspaceEntitlement(tier, feature).allowed;
}

/** DB-shaped default settings for a workspace on a tier (mirrors the migration). */
export function buildDefaultTierSettings(
  workspaceId: string,
  tier: unknown = "free",
): WorkspaceTierSettingsRow {
  const planTier = normalizePlanTier(tier) ?? "free";
  const entitlements = TIER_ENTITLEMENTS[planTier];
  return {
    workspace_id: workspaceId,
    plan_tier: planTier,
    morning_brief_enabled: true,
    morning_brief_channel: "email",
    white_label_brand: null,
    max_knowledge_files: entitlements.max_knowledge_files,
    daily_competitor_monitor: entitlements.daily_competitor_monitor,
  };
}

export function normalizeTierSettingsRow(
  row: Partial<WorkspaceTierSettingsRow> | null | undefined,
  workspaceId = "",
): WorkspaceTierSettingsView {
  const resolvedWorkspaceId = cleanString(row?.workspace_id) || workspaceId;
  const defaults = buildDefaultTierSettings(resolvedWorkspaceId, row?.plan_tier ?? "free");
  const planTier = normalizePlanTier(row?.plan_tier) ?? defaults.plan_tier;
  const channel = cleanString(row?.morning_brief_channel).toLowerCase();
  const normalized: WorkspaceTierSettingsRow = {
    workspace_id: resolvedWorkspaceId,
    plan_tier: planTier,
    morning_brief_enabled:
      typeof row?.morning_brief_enabled === "boolean"
        ? row.morning_brief_enabled
        : defaults.morning_brief_enabled,
    morning_brief_channel: (MORNING_BRIEF_CHANNELS as readonly string[]).includes(channel)
      ? (channel as MorningBriefChannel)
      : defaults.morning_brief_channel,
    white_label_brand:
      typeof row?.white_label_brand === "string" && row.white_label_brand.trim()
        ? row.white_label_brand.trim()
        : null,
    max_knowledge_files:
      typeof row?.max_knowledge_files === "number" && Number.isFinite(row.max_knowledge_files)
        ? Math.floor(row.max_knowledge_files)
        : defaults.max_knowledge_files,
    daily_competitor_monitor:
      typeof row?.daily_competitor_monitor === "boolean"
        ? row.daily_competitor_monitor
        : defaults.daily_competitor_monitor,
    ...(cleanString(row?.updated_at) ? { updated_at: cleanString(row?.updated_at) } : {}),
  };
  return {
    ...normalized,
    workspaceId: normalized.workspace_id,
    planTier: normalized.plan_tier,
    morningBriefEnabled: normalized.morning_brief_enabled,
    morningBriefChannel: normalized.morning_brief_channel,
    whiteLabelBrand: normalized.white_label_brand,
    maxKnowledgeFiles: normalized.max_knowledge_files,
    dailyCompetitorMonitor: normalized.daily_competitor_monitor,
  };
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(record, key) && record[key] !== undefined;
}

function pick(
  record: Record<string, unknown>,
  ...keys: string[]
): { present: boolean; value: unknown } {
  for (const key of keys) {
    if (hasOwn(record, key)) return { present: true, value: record[key] };
  }
  return { present: false, value: undefined };
}

/**
 * Validate and normalize a tier-settings PATCH body against the current
 * settings. The returned patch never carries `workspace_id` (the row is
 * keyed by the caller's resolved workspace), synced entitlement defaults
 * are applied when `plan_tier` changes, and tier-gated fields
 * (white-label, daily monitor, knowledge-file cap) are rejected for tiers
 * that do not include them.
 */
export function sanitizeTierSettingsPatch(
  input: unknown,
  current?: Partial<WorkspaceTierSettingsRow> | null,
): SanitizeTierPatchResult {
  const currentTier = normalizePlanTier(current?.plan_tier) ?? "free";
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      ok: false,
      code: "invalid_request",
      reason: "request body must be an object",
      effectiveTier: currentTier,
    };
  }
  const record = input as Record<string, unknown>;
  const planPick = pick(record, "plan_tier", "planTier", "tier");
  let effectiveTier = currentTier;
  if (planPick.present) {
    const normalized = normalizePlanTier(planPick.value);
    if (!normalized) {
      return {
        ok: false,
        code: "invalid_request",
        reason: "plan_tier must be free, pro, or agency",
        effectiveTier: currentTier,
      };
    }
    effectiveTier = normalized;
  }
  const entitlements = TIER_ENTITLEMENTS[effectiveTier];
  const patch: TierSettingsPatch = {};
  const deny = (reason: string): SanitizeTierPatchResult => ({
    ok: false,
    code: "entitlement_denied",
    reason,
    effectiveTier,
  });

  if (planPick.present) patch.plan_tier = effectiveTier;

  const enabledPick = pick(record, "morning_brief_enabled", "morningBriefEnabled");
  const enabledValue = enabledPick.value;
  if (enabledPick.present) {
    if (typeof enabledValue !== "boolean") {
      return {
        ok: false,
        code: "invalid_request",
        reason: "morning_brief_enabled must be a boolean",
        effectiveTier,
      };
    }
    patch.morning_brief_enabled = enabledValue;
  }

  const channelPick = pick(record, "morning_brief_channel", "morningBriefChannel");
  if (channelPick.present) {
    const channel = cleanString(channelPick.value).toLowerCase();
    if (!(MORNING_BRIEF_CHANNELS as readonly string[]).includes(channel)) {
      return {
        ok: false,
        code: "invalid_request",
        reason: "morning_brief_channel must be email, line, both, or off",
        effectiveTier,
      };
    }
    patch.morning_brief_channel = channel as MorningBriefChannel;
    if (channel === "off") patch.morning_brief_enabled = false;
    if (channel !== "off" && enabledPick.present && enabledValue === true) {
      patch.morning_brief_enabled = true;
    }
  }

  const maxPick = pick(record, "max_knowledge_files", "maxKnowledgeFiles");
  if (maxPick.present) {
    const value = maxPick.value;
    if (typeof value !== "number" || !Number.isInteger(value) || value < -1) {
      return {
        ok: false,
        code: "invalid_request",
        reason: "max_knowledge_files must be an integer >= -1",
        effectiveTier,
      };
    }
    const cap = entitlements.max_knowledge_files;
    if (cap !== -1 && (value === -1 || value > cap)) {
      return deny(`max_knowledge_files ${value} exceeds the ${effectiveTier} tier entitlement`);
    }
    patch.max_knowledge_files = value;
  }

  const dailyPick = pick(record, "daily_competitor_monitor", "dailyCompetitorMonitor");
  const dailyValue = dailyPick.value;
  if (dailyPick.present) {
    if (typeof dailyValue !== "boolean") {
      return {
        ok: false,
        code: "invalid_request",
        reason: "daily_competitor_monitor must be a boolean",
        effectiveTier,
      };
    }
    if (dailyValue && !entitlements.daily_competitor_monitor) {
      return deny("daily_competitor_monitor requires pro tier");
    }
    patch.daily_competitor_monitor = dailyValue;
  }

  const whiteLabelPick = pick(
    record,
    "white_label_brand",
    "whiteLabelBrand",
    "white_label",
    "whiteLabel",
  );
  if (whiteLabelPick.present) {
    const value = whiteLabelPick.value;
    if (value !== null && typeof value !== "string") {
      return {
        ok: false,
        code: "invalid_request",
        reason: "white_label_brand must be a string or null",
        effectiveTier,
      };
    }
    const brand = value === null ? null : value.trim() || null;
    if (brand && !entitlements.whiteLabelBrand) {
      return deny("white_label_brand requires agency tier");
    }
    if (brand && brand.length > 120) {
      return {
        ok: false,
        code: "invalid_request",
        reason: "white_label_brand must be at most 120 characters",
        effectiveTier,
      };
    }
    patch.white_label_brand = brand;
  }

  if (planPick.present) {
    if (!maxPick.present) patch.max_knowledge_files = entitlements.max_knowledge_files;
    if (!dailyPick.present) patch.daily_competitor_monitor = entitlements.daily_competitor_monitor;
    if (!whiteLabelPick.present && effectiveTier !== "agency") patch.white_label_brand = null;
  }

  return { ok: true, patch, effectiveTier };
}

export type WorkspaceTierStore = {
  getSettings: (workspaceId: string) => Promise<WorkspaceTierSettingsView>;
  upsertSettings: (
    workspaceId: string,
    patch: TierSettingsPatch,
  ) => Promise<WorkspaceTierSettingsView>;
};

export type TierStoreOptions = {
  client?: SupabaseClient;
  store?: WorkspaceTierStore;
  now?: Date | string;
};

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

/** Supabase-backed tier store used in production (service role). */
export function createSupabaseWorkspaceTierStore(
  db: SupabaseClient = supabaseAdmin(),
): WorkspaceTierStore {
  const getSettings = async (workspaceId: string): Promise<WorkspaceTierSettingsView> => {
    const { data, error } = await db
      .from("workspace_tier_settings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) throw new Error(`load workspace_tier_settings: ${error.message}`);
    return normalizeTierSettingsRow((data ?? null) as WorkspaceTierSettingsRow | null, workspaceId);
  };
  return {
    getSettings,
    async upsertSettings(workspaceId, patch) {
      const current = await getSettings(workspaceId);
      const { data, error } = await db
        .from("workspace_tier_settings")
        .upsert(
          { workspace_id: workspaceId, ...patch, updated_at: new Date().toISOString() },
          { onConflict: "workspace_id" },
        )
        .select("*")
        .maybeSingle();
      if (error) throw new Error(`save workspace_tier_settings: ${error.message}`);
      if (data) return normalizeTierSettingsRow(data as WorkspaceTierSettingsRow, workspaceId);
      return normalizeTierSettingsRow(
        { ...(current as WorkspaceTierSettingsRow), ...patch, workspace_id: workspaceId },
        workspaceId,
      );
    },
  };
}

function resolveStore(options: TierStoreOptions): WorkspaceTierStore {
  return options.store ?? createSupabaseWorkspaceTierStore(options.client ?? supabaseAdmin());
}

/** Read one workspace's tier settings (free defaults when no row exists yet). */
export async function getWorkspaceTierSettings(
  workspaceId: string,
  options: TierStoreOptions = {},
): Promise<WorkspaceTierSettingsView> {
  return resolveStore(options).getSettings(workspaceId);
}

/** Sanitize and persist a tier-settings patch for exactly one workspace. */
export async function updateWorkspaceTierSettings(
  workspaceId: string,
  patchInput: unknown,
  options: TierStoreOptions & { current?: WorkspaceTierSettingsView } = {},
): Promise<
  | { ok: true; settings: WorkspaceTierSettingsView; patch: TierSettingsPatch }
  | { ok: false; code: string; reason: string; effectiveTier: PlanTier }
> {
  const store = resolveStore(options);
  const current = options.current ?? (await store.getSettings(workspaceId));
  const sanitized = sanitizeTierSettingsPatch(patchInput, current);
  if (!sanitized.ok) return sanitized;
  if (Object.keys(sanitized.patch).length === 0) {
    return {
      ok: false,
      code: "invalid_request",
      reason: "no updatable tier settings were provided",
      effectiveTier: sanitized.effectiveTier,
    };
  }
  const settings = await store.upsertSettings(workspaceId, sanitized.patch);
  return { ok: true, settings, patch: sanitized.patch };
}

export function tierSettingsUpdatedAt(now: Date | string | undefined): string {
  return toNowDate(now).toISOString();
}
