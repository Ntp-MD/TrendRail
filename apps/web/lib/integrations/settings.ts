import "server-only";

import { encryptSecret, keyHint } from "@/lib/integrations/crypto";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Browser-facing projections: ciphertext and unscoped rows never cross this boundary. */
export type IntegrationSettingView = {
  sourceId: string;
  enabled: boolean;
  keyHint: string | null;
};

export type SetupRequestView = {
  id: string;
  status: string;
  resultMessage: string | null;
};

/** The encryption secret must be configured; trimming keeps stray whitespace out of the key. */
export function requireEncryptionSecret(): string {
  const secret = process.env.INTEGRATION_KEY_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "INTEGRATION_KEY_SECRET is missing or empty; cannot encrypt integration credentials.",
    );
  }
  return secret;
}

const SETTINGS_COLUMNS = "source_id,enabled,key_hint";
const REQUEST_COLUMNS = "id,status,result_message";

type SettingRow = {
  source_id: string;
  enabled: boolean;
  key_hint: string | null;
};

type RequestRow = {
  id: string;
  status: string;
  result_message: string | null;
};

/** Sanitized settings for one workspace; key_hint is the only credential field exposed. */
export async function getIntegrationSettings(
  workspaceId: string,
): Promise<IntegrationSettingView[]> {
  const { data, error } = await supabaseAdmin()
    .from("integration_settings")
    .select(SETTINGS_COLUMNS)
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SettingRow[];
  return rows.map((row) => ({
    sourceId: row.source_id,
    enabled: row.enabled,
    keyHint: row.key_hint,
  }));
}

/** Poll one request by all three scope values; a miss is null, never a broader lookup. */
export async function getSetupRequest(
  workspaceId: string,
  userId: string,
  requestId: string,
): Promise<SetupRequestView | null> {
  const { data, error } = await supabaseAdmin()
    .from("integration_setup_requests")
    .select(REQUEST_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as RequestRow;
  return {
    id: row.id,
    status: row.status,
    resultMessage: row.result_message,
  };
}

/** Queue a browser-login request for the calling user in the given workspace. */
export async function createSetupRequest(input: {
  workspaceId: string;
  userId: string;
  sourceId: string;
}): Promise<string> {
  const { data, error } = await supabaseAdmin()
    .from("integration_setup_requests")
    .insert({
      workspace_id: input.workspaceId,
      user_id: input.userId,
      source_id: input.sourceId,
      action: "open_browser",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return String((data as { id: string }).id);
}

/** Persist an encrypted credential plus its display hint for one workspace/source. */
export async function saveCredential(input: {
  workspaceId: string;
  sourceId: string;
  key: string;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("integration_settings")
    .upsert(
      {
        workspace_id: input.workspaceId,
        source_id: input.sourceId,
        key_ciphertext: encryptSecret(input.key, requireEncryptionSecret()),
        key_hint: keyHint(input.key),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,source_id" },
    );
  if (error) throw new Error(error.message);
}

/** Persist the enable flag for one workspace/source without touching its credential. */
export async function setSourceEnabled(input: {
  workspaceId: string;
  sourceId: string;
  enabled: boolean;
}): Promise<void> {
  const { error } = await supabaseAdmin().from("integration_settings").upsert(
    {
      workspace_id: input.workspaceId,
      source_id: input.sourceId,
      enabled: input.enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id,source_id" },
  );
  if (error) throw new Error(error.message);
}
