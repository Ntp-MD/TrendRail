"use server";

import "server-only";
import { revalidatePath } from "next/cache";

import { getVerifiedUser } from "@/lib/auth/verified-user";
import { createSetupRequest, saveCredential, setSourceEnabled } from "@/lib/integrations/settings";
import { setupModeFor } from "@/lib/integrations/source-help";
import { testProviderConnection } from "@/lib/integrations/test-connection";
import { assertWritable } from "@/lib/variant";
import { activeWorkspaceId, requireWorkspacePermission } from "@/lib/workspaces/scoped";

/**
 * Caller identity and workspace always come from the authenticated session, never
 * from client input. Fail closed when either cannot be resolved.
 */
async function callerScope(): Promise<{ userId: string; workspaceId: string }> {
  assertWritable();
  const user = await getVerifiedUser();
  const workspaceId = await activeWorkspaceId();
  if (!user.id || !workspaceId) throw new Error("workspace membership required");
  await requireWorkspacePermission("sources.manage");
  return { userId: user.id, workspaceId };
}

/** Queue a worker-driven browser login for the calling user in their workspace. */
export async function requestOpenBrowser(sourceId: string): Promise<string> {
  const { userId, workspaceId } = await callerScope();
  return createSetupRequest({ workspaceId, userId, sourceId });
}

/**
 * Test the key currently typed in the form, in-process. The result is returned
 * directly: no request row is written and nothing is polled. The mode is derived
 * from the same descriptor the page uses, so it cannot disagree with the UI.
 */
export async function requestTestConnection(
  sourceId: string,
  key: string,
): Promise<{ ok: boolean; message: string }> {
  await callerScope();
  return testProviderConnection(sourceId, key, setupModeFor(sourceId));
}

/** Persist an encrypted credential for the caller's workspace. */
export async function saveIntegrationKey(sourceId: string, key: string): Promise<void> {
  const { workspaceId } = await callerScope();
  await saveCredential({ workspaceId, sourceId, key });
}

/** Persist the enable flag for the caller's workspace. */
export async function toggleSource(sourceId: string, enabled: boolean): Promise<void> {
  const { workspaceId } = await callerScope();
  await setSourceEnabled({ workspaceId, sourceId, enabled });
  revalidatePath("/live");
  revalidatePath("/live/sources");
}
