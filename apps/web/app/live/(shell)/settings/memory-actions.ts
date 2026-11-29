"use server";

import { revalidatePath } from "next/cache";

import { getVerifiedUser } from "@/lib/auth/verified-user";
import { clearRailMemory } from "@/lib/rail/memory";
import { supabaseAdmin } from "@/lib/supabase/server";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

export async function setRailMemoryEnabled(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("members.manage");
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const enabled = form.get("enabled") === "on";
  const { error } = await supabaseAdmin()
    .from("workspaces")
    .update({ rail_memory_enabled: enabled })
    .eq("id", scope.workspaceId);
  if (error) throw new Error("memory setting write failed");
  revalidatePath("/live/settings");
}

export async function clearRailMemoryAction(): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("members.manage");
  const scope = await writeScope();
  const user = await getVerifiedUser();
  if (!scope.workspaceId || !user.id) throw new Error("workspace context missing");
  const result = await clearRailMemory({ workspaceId: scope.workspaceId, accountId: user.id });
  if (!result.ok) throw new Error("memory clear failed");
  revalidatePath("/live/settings");
}
