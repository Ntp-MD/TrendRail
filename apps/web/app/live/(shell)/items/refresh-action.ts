"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { REFRESH_VIEW_LIMIT, refreshYoutubeViews } from "@/lib/collect/refresh-views";
import { getLang } from "@/lib/i18n-server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import {
  activeWorkspaceId,
  requireActorId,
  requireWorkspacePermission,
} from "@/lib/workspaces/scoped";

export async function refreshViews(form: FormData): Promise<void> {
  assertWritable();
  await requireActorId();
  await requireWorkspacePermission("collect.run");
  const workspaceId = await activeWorkspaceId();
  if (!workspaceId || form.get("workspaceId") !== workspaceId) {
    throw new Error("Workspace changed. Reload the item list before refreshing views.");
  }

  const ids = String(form.get("itemIds") ?? "").split(",");
  const view = String(form.get("view") ?? "");
  const query = view.length <= 2_048 ? new URLSearchParams(view).toString() : "";
  const lang = await getLang();
  const th = lang === "th";

  try {
    if (!ids[0] || ids.length > REFRESH_VIEW_LIMIT) throw new Error("Invalid refresh batch");
    const { updated, unchanged, unavailable } = await refreshYoutubeViews(workspaceId, ids);
    const available = [
      updated > 0 ? (th ? `อัปเดต ${updated} รายการ` : `Updated: ${updated}`) : "",
      unchanged > 0 ? (th ? `ยอดเดิม ${unchanged} รายการ` : `Unchanged: ${unchanged}`) : "",
      unavailable > 0
        ? th
          ? `คงยอดเดิม ${unavailable} รายการที่อัปเดตไม่ได้`
          : `Kept saved counts for ${unavailable} unavailable ${unavailable === 1 ? "item" : "items"}`
        : "",
    ].filter(Boolean);
    await flashToast(available.join(" · "), unavailable > 0 ? "info" : "success");
    if (updated > 0) {
      revalidatePath("/live");
      revalidatePath("/live/items");
    }
  } catch {
    await flashToast(
      th ? "อัปเดตยอดวิวไม่ได้ ลองใหม่อีกครั้ง" : "Could not refresh views. Try again.",
      "error",
    );
  }

  redirect(`/live/items${query ? `?${query}` : ""}`);
}
