import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";
import { normalizeKeywordScope, shareExpiryMs, shareState } from "@/lib/workspaces/shares-core";
import { createOpaqueToken, hashOpaqueToken, isOpaqueToken } from "@/lib/workspaces/tokens";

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
};

type ShareLookup = {
  id: string;
  workspace_id: string;
  keyword_scope: string[];
  expires_at: string;
  allow_downloads: boolean;
  created_at: string;
  revoked_at: string | null;
  view_count: number;
  workspaces: { name: string; deleted_at: string | null } | null;
};

export async function createWorkspaceShare(input: {
  workspaceId: string;
  keywords: string[];
  days: number;
  allowDownloads: boolean;
  createdBy: string;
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
    });
  if (error) throw new Error(error.message);
  return token;
}

export async function lookupWorkspaceShare(token: string): Promise<WorkspaceShareRow | null> {
  if (!isOpaqueToken(token)) return null;
  const { data, error } = await supabaseAdmin()
    .from("workspace_shares")
    .select(
      "id,workspace_id,keyword_scope,expires_at,allow_downloads,created_at,revoked_at,view_count,workspaces(name,deleted_at)",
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
  };
}

export async function listWorkspaceShares(workspaceId: string): Promise<WorkspaceShareRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("workspace_shares")
    .select(
      "id,workspace_id,keyword_scope,expires_at,allow_downloads,created_at,revoked_at,view_count,workspaces(name,deleted_at)",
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
