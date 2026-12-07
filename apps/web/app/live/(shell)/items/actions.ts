"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { itemReturnHref } from "@/lib/data/item-return";

import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

const MAX_URL_LENGTH = 2048;

function assertHttpUrl(value: string, field: string): void {
  if (value.length > MAX_URL_LENGTH) {
    throw new Error(`${field} must be 2048 characters or fewer`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${field} must be an absolute URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${field} must use http or https`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${field} must not include credentials`);
  }
}

export async function createItem(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const keyword = text(form, "keyword");
  const url = text(form, "url");
  const canonicalUrl = text(form, "canonical_url") || url;
  const channelUrl = text(form, "channel_url");
  const title = text(form, "title");
  if (!keyword || !url || !title) throw new Error("keyword, url and title are required");

  assertHttpUrl(url, "url");
  assertHttpUrl(canonicalUrl, "canonical_url");
  if (channelUrl) assertHttpUrl(channelUrl, "channel_url");

  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .upsert(
      {
        user_id: scope.ownerId,
        ...(scope.workspaceId ? { workspace_id: scope.workspaceId } : {}),
        keyword,
        source: text(form, "source") || "youtube",
        url,
        canonical_url: canonicalUrl,
        ...(channelUrl ? { channel_url: channelUrl } : {}),
        title,
        body: text(form, "body"),
        author: text(form, "author"),
        score: Number(form.get("score")) || 0,
        metric: "views",
        published: text(form, "published") || null,
      },
      {
        onConflict: scope.workspaceId
          ? "workspace_id,keyword_key,canonical_url"
          : "user_id,keyword_key,canonical_url",
      },
    );
  if (error) throw new Error(error.message);

  await flashToast("Item created");
  revalidatePath("/live");
  revalidatePath("/live/items");
  redirect("/live/items");
}

export async function archiveItem(id: string): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ archived_at: new Date().toISOString(), deleted_at: null })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Item archived");
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/archive");
}

export async function restoreItem(id: string): Promise<void> {
  await restoreItems([id]);
}

/** Restore one or more soft-deleted items back to active (used by the undo toast). */
export async function restoreItems(ids: string[]): Promise<void> {
  if (!ids.length) return;
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ archived_at: null, deleted_at: null })
    .in("id", ids)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Item restored");
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/archive");
  revalidatePath("/live/trash");
}

export async function deleteItem(id: string): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Item moved to trash", "success", {
    label: "Undo",
    ids: [id],
  });
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/archive");
  revalidatePath("/live/trash");
}

export async function purgeItem(id: string): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .delete()
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Item deleted permanently");
  revalidatePath("/live/trash");
}

export async function updateItem(id: string, view: string, form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("items")
    .update({
      title: text(form, "title"),
      body: text(form, "body"),
      author: text(form, "author"),
      keyword: text(form, "keyword"),
      score: Number(form.get("score")) || 0,
    })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Item updated");
  revalidatePath("/live/items");
  redirect(itemReturnHref(id, view));
}

function ids(form: FormData): string[] {
  return form.getAll("ids").map(String).filter(Boolean);
}

export async function bulkArchive(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const list = ids(form);
  if (!list.length) return;
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ archived_at: new Date().toISOString(), deleted_at: null })
    .in("id", list)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Selected items archived");
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/archive");
}

export async function bulkDelete(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const list = ids(form);
  if (!list.length) return;
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", list)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Selected items moved to trash", "success", {
    label: "Undo",
    ids: list,
  });
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/trash");
}

export async function bulkMove(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const list = ids(form);
  const keyword = text(form, "to_keyword");
  if (!list.length || !keyword) return;
  const { error } = await supabaseAdmin()
    .from("items")
    .update({ keyword })
    .in("id", list)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Selected items moved");
  revalidatePath("/live");
  revalidatePath("/live/items");
}
