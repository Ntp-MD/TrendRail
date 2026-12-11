"use server";

import { revalidatePath } from "next/cache";
import { validateCompetitorInput } from "@/lib/ai/contracts";
import { addCompetitor, deleteCompetitor, setCompetitorConfirmed } from "@/lib/data/competitors";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

const COMPETITOR_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะจัดการคู่แข่งได้";

/** Add or update a workspace competitor from Settings -> Brain. */
export async function addCompetitorAction(form: FormData): Promise<void> {
  assertWritable();
  try {
    await requireWorkspacePermission("items.manage");
  } catch {
    await flashToast(COMPETITOR_DENIED_TH, "error");
    revalidatePath("/live/settings");
    return;
  }

  const parsed = validateCompetitorInput({
    name: String(form.get("name") ?? ""),
    aliases: String(form.get("aliases") ?? ""),
    urls: String(form.get("urls") ?? ""),
    category: String(form.get("category") ?? ""),
    notes: String(form.get("notes") ?? ""),
    confirmed: String(form.get("confirmed") ?? "") === "yes" || form.get("confirmed") === "on",
  });
  if (!parsed.ok) {
    await flashToast(parsed.error, "error");
    revalidatePath("/live/settings");
    return;
  }

  await addCompetitor(parsed.value);
  await flashToast("บันทึกข้อมูลคู่แข่งแล้ว");
  revalidatePath("/live/settings");
  revalidatePath("/live/knowledge");
}

/** Confirm or unconfirm an existing workspace competitor. */
export async function toggleCompetitorConfirmAction(form: FormData): Promise<void> {
  assertWritable();
  try {
    await requireWorkspacePermission("items.manage");
  } catch {
    await flashToast(COMPETITOR_DENIED_TH, "error");
    revalidatePath("/live/settings");
    return;
  }

  const id = String(form.get("id") ?? "").trim();
  const nextConfirmed = String(form.get("confirmed") ?? "") === "yes";
  if (!id) return;

  await setCompetitorConfirmed(id, nextConfirmed);
  await flashToast(nextConfirmed ? "ยืนยันคู่แข่งแล้ว" : "เปลี่ยนเป็นรอตรวจสอบแล้ว");
  revalidatePath("/live/settings");
  revalidatePath("/live/knowledge");
}

/** Delete a workspace competitor from the current workspace. */
export async function deleteCompetitorAction(form: FormData): Promise<void> {
  assertWritable();
  try {
    await requireWorkspacePermission("items.manage");
  } catch {
    await flashToast(COMPETITOR_DENIED_TH, "error");
    revalidatePath("/live/settings");
    return;
  }

  const id = String(form.get("id") ?? "").trim();
  if (!id) return;

  await deleteCompetitor(id);
  await flashToast("ลบคู่แข่งแล้ว");
  revalidatePath("/live/settings");
  revalidatePath("/live/knowledge");
}
