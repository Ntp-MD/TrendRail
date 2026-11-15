"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createRefreshJob } from "@/lib/data/jobs";
import { logEvent } from "@/lib/log-event";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";
import { flashToast } from "@/lib/toast";

export async function enqueueRefresh(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const q = String(form.get("q") ?? "").trim();
  let id: number;
  try {
    id = await createRefreshJob({ q });
  } catch {
    redirect("/live/items?error=jobs_table");
  }
  logEvent("refresh_started", { hasKeyword: Boolean(q) });
  await flashToast("Refresh queued");
  revalidatePath("/live/items");
  redirect(`/live/items?job=${id}`);
}
