import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { normalizeKeywordScope, shareExpiryMs, shareState } from "@/lib/workspaces/shares-core";
import { createOpaqueToken, hashOpaqueToken, isOpaqueToken } from "@/lib/workspaces/tokens";

export type ShareAnswerSnapshot = {
  question: string;
  reply: string;
  sources: Array<{ title: string; url: string; sourceDomain: string | null }>;
  createdAt: string;
};

export type WorkspaceShareRow = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  keywords: string[];
  expiresAt: string;
  allowDownloads: boolean;
  createdAt: string;
  viewCount: number;
  state: ReturnType<typeof shareState>;
  answer: ShareAnswerSnapshot | null;
};

const SHARE_ANSWER_QUESTION_MAX = 1000;
const SHARE_ANSWER_REPLY_MAX = 12000;
const SHARE_ANSWER_SOURCES_MAX = 8;
const SHARE_ANSWER_SOURCE_TITLE_MAX = 300;

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function truncateTo(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function normalizeShareAnswerSources(
  value: unknown,
): ShareAnswerSnapshot["sources"] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const sources: ShareAnswerSnapshot["sources"] = [];
  for (const entry of value) {
    if (sources.length >= SHARE_ANSWER_SOURCES_MAX) break;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const url = trimmedString((entry as Record<string, unknown>).url);
    if (!url || seen.has(url)) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:") continue;
    seen.add(url);
    const hostname = parsed.hostname;
    const sourceDomain = hostname
      ? hostname.replace(/^www\./, "") || null
      : null;
    const title =
      truncateTo(
        trimmedString((entry as Record<string, unknown>).title),
        SHARE_ANSWER_SOURCE_TITLE_MAX,
      ) || truncateTo(hostname || url, SHARE_ANSWER_SOURCE_TITLE_MAX);
    sources.push({ title, url, sourceDomain });
  }
  return sources;
}

/**
 * Pure normalization for a Raily answer snapshot bound for storage on a share.
 * Trims and truncates (never throws); empty question/reply -> null.
 * `createdAt` is always the server time of this call.
 */
export function normalizeShareAnswerSnapshot(
  value: unknown,
): ShareAnswerSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const question = truncateTo(
    trimmedString(record.question),
    SHARE_ANSWER_QUESTION_MAX,
  );
  const reply = truncateTo(trimmedString(record.reply), SHARE_ANSWER_REPLY_MAX);
  if (!question || !reply) return null;
  return {
    question,
    reply,
    sources: normalizeShareAnswerSources(record.sources),
    createdAt: new Date().toISOString(),
  };
}

/** Stored snapshots keep their creation time on read; only re-validated, never re-stamped. */
function storedShareAnswerSnapshot(value: unknown): ShareAnswerSnapshot | null {
  const normalized = normalizeShareAnswerSnapshot(value);
  if (!normalized) return null;
  const rawCreatedAt = (value as Record<string, unknown>).createdAt;
  if (typeof rawCreatedAt === "string") {
    const createdAt = rawCreatedAt.trim();
    if (createdAt && Number.isFinite(Date.parse(createdAt))) {
      return { ...normalized, createdAt };
    }
  }
  return normalized;
}

type ShareLookup = {
  id: string;
  workspace_id: string;
  keyword_scope: string[];
  expires_at: string;
  allow_downloads: boolean;
  created_at: string;
  revoked_at: string | null;
  view_count: number;
  answer_snapshot: unknown;
  workspaces: { name: string; deleted_at: string | null } | null;
};

export async function createWorkspaceShare(input: {
  workspaceId: string;
  keywords: string[];
  days: number;
  allowDownloads: boolean;
  createdBy: string;
  answer?: unknown;
}): Promise<string> {
  const expiresAt = shareExpiryMs(input.days);
  if (!expiresAt) throw new Error("invalid share expiry");
  const { token, tokenHash } = createOpaqueToken();
  const { error } = await supabaseAdmin()
    .from("workspace_shares")
    .insert({
      workspace_id: input.workspaceId,
      token_hash: tokenHash,
      keyword_scope: normalizeKeywordScope(input.keywords.join(",")),
      expires_at: expiresAt,
      allow_downloads: input.allowDownloads,
      created_by: input.createdBy,
      answer_snapshot: normalizeShareAnswerSnapshot(input.answer ?? null),
    });
  if (error) throw new Error(error.message);
  return token;
}

export async function lookupWorkspaceShare(token: string): Promise<WorkspaceShareRow | null> {
  if (!isOpaqueToken(token)) return null;
  const { data, error } = await supabaseAdmin()
    .from("workspace_shares")
    .select(
      "id,workspace_id,keyword_scope,expires_at,allow_downloads,created_at,revoked_at,view_count,answer_snapshot,workspaces(name,deleted_at)",
    )
    .eq("token_hash", hashOpaqueToken(token))
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as ShareLookup;
  if (!row.workspaces || row.workspaces.deleted_at) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspaces.name,
    keywords: row.keyword_scope ?? [],
    expiresAt: row.expires_at,
    allowDownloads: row.allow_downloads,
    createdAt: row.created_at,
    viewCount: row.view_count,
    state: shareState(row),
    answer: storedShareAnswerSnapshot(row.answer_snapshot ?? null),
  };
}

export async function listWorkspaceShares(workspaceId: string): Promise<WorkspaceShareRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("workspace_shares")
    .select(
      "id,workspace_id,keyword_scope,expires_at,allow_downloads,created_at,revoked_at,view_count,answer_snapshot,workspaces(name,deleted_at)",
    )
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`workspace shares: ${error.message}`);
  return ((data ?? []) as unknown as ShareLookup[])
    .filter((row) => row.workspaces && !row.workspaces.deleted_at)
    .map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      workspaceName: row.workspaces?.name ?? "",
      keywords: row.keyword_scope ?? [],
      expiresAt: row.expires_at,
      allowDownloads: row.allow_downloads,
      createdAt: row.created_at,
      viewCount: row.view_count,
      state: shareState(row),
      answer: storedShareAnswerSnapshot(row.answer_snapshot ?? null),
    }));
}

export async function revokeWorkspaceShare(workspaceId: string, id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("workspace_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null);
  if (error) throw new Error(error.message);
}

/** Best-effort public view counter; never blocks rendering the share page. */
export async function recordShareView(id: string): Promise<void> {
  try {
    const db = supabaseAdmin();
    const { data } = await db
      .from("workspace_shares")
      .select("view_count")
      .eq("id", id)
      .maybeSingle();
    await db
      .from("workspace_shares")
      .update({
        view_count: Number((data as { view_count?: number } | null)?.view_count ?? 0) + 1,
        last_viewed_at: new Date().toISOString(),
      })
      .eq("id", id);
  } catch {
    // Analytics only.
  }
}
