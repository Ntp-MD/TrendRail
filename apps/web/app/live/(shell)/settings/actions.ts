"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createCollectJob } from "@/lib/data/jobs";
import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

/** Collectors the worker should run from this button; same list the worker schedules. */
function collectConnectors(): string[] {
  return (
    process.env.COLLECT_CONNECTORS ?? "gnews_search,gdelt_doc,google_trends_th,wikipedia_top_th"
  )
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function list(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Set/replace the signed-in account password (magic-link login is disabled). */
export async function updateOwnPassword(form: FormData): Promise<void> {
  assertWritable();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password.length < 8) redirect("/live/settings?section=account&passwordError=length");
  if (password !== confirm) redirect("/live/settings?section=account&passwordError=confirm");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/live/settings?section=account&passwordError=update");
  await flashToast("Password updated");
  revalidatePath("/live/settings");
  redirect("/live/settings?section=account&passwordSet=1");
}

export async function createProfile(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("sources.manage");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("profiles")
    .upsert(
      {
        user_id: scope.ownerId,
        ...(scope.workspaceId ? { workspace_id: scope.workspaceId } : {}),
        name,
        keywords: list(form.get("keywords")),
        sources: list(form.get("sources")),
      },
      {
        onConflict: scope.workspaceId ? "workspace_id,name" : "user_id,name",
      },
    );
  if (error) throw new Error(error.message);
  await flashToast("Profile saved");
  revalidatePath("/live", "layout");
  revalidatePath("/live/settings");
}

export async function deleteProfile(id: string): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("sources.manage");
  const scope = await writeScope();
  const { error } = await supabaseAdmin()
    .from("profiles")
    .delete()
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Profile deleted");
  revalidatePath("/live", "layout");
  revalidatePath("/live/settings");
}

export async function collectProfile(id: string): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const scope = await writeScope();
  const { data, error } = await supabaseAdmin()
    .from("profiles")
    .select("keywords")
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const keywords = ((data as { keywords?: string[] } | null)?.keywords ?? []).filter(Boolean);
  const connectors = collectConnectors();
  const jobs = [];
  for (const keyword of keywords) {
    for (const connector_id of connectors) {
      if (keyword === "*" && !["google_trends_th", "wikipedia_top_th"].includes(connector_id))
        continue;
      jobs.push(
        createCollectJob({
          connector_id,
          scope: { keyword },
          mode: "manual",
          dry_run: true,
          max_records: 50,
        }),
      );
    }
  }
  await Promise.all(jobs);
  await flashToast("Collect queued");
  logEvent("collect_started", {
    kind: "collect",
    keywords: keywords.length,
    connectors: connectors.length,
  });
  revalidatePath("/live/settings");
  redirect(`/live/settings?section=jobs&collect=${jobs.length}`);
}

export async function cancelJob(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const scope = await writeScope();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id < 1) redirect("/live/settings?section=jobs&error=job");
  const { error } = await supabaseAdmin()
    .from("jobs")
    .update({ cancel_requested: true })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId)
    .in("status", ["queued", "running"]);
  if (error) throw new Error(error.message);
  await flashToast("Cancellation requested");
  revalidatePath("/live/settings");
  redirect(`/live/settings?section=jobs&cancel=${id}`);
}

/** Cancel from the shell indicator: updates in place instead of redirecting to Settings. */
export async function cancelActiveJob(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const scope = await writeScope();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id < 1) return;
  const { error } = await supabaseAdmin()
    .from("jobs")
    .update({ cancel_requested: true })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId)
    .in("status", ["queued", "running"]);
  if (error) throw new Error(error.message);
  await flashToast("Cancellation requested");
  revalidatePath("/live", "layout");
}

/** Mark a stale job cancelled (never delete the row) when no worker will finish it. */
export async function discardJob(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const scope = await writeScope();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id < 1) redirect("/live/settings?section=jobs&error=job");
  const { error } = await supabaseAdmin()
    .from("jobs")
    .update({
      status: "cancelled",
      error: "stale: no worker heartbeat; discarded by owner",
      finished_at: new Date().toISOString(),
      lease_owner: null,
      lease_until: null,
    })
    .eq("id", id)
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId)
    .in("status", ["queued", "running"]);
  if (error) throw new Error(error.message);
  await flashToast("Job discarded");
  revalidatePath("/live/settings");
  redirect(`/live/settings?section=jobs&discard=${id}`);
}

type ImportItem = {
  keyword?: string;
  source?: string;
  url?: string;
  canonical_url?: string;
  title?: string;
  body?: string;
  author?: string;
  channel_url?: string;
  score?: number;
  metric?: string;
  views?: number | null;
  published?: string | null;
  asset?: string | null;
};

export async function pruneOld(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const days = Number(form.get("days") ?? 0);
  if (!Number.isFinite(days) || days <= 0) return;
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const { error } = await supabaseAdmin()
    .from("items")
    .delete()
    .lt("published", cutoff)
    .in("source", ["youtube", "gnews", "tiktok"])
    .eq(scope.workspaceId ? "workspace_id" : "user_id", scope.workspaceId ?? scope.ownerId);
  if (error) throw new Error(error.message);
  await flashToast("Old items pruned");
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/settings");
}

export async function importItems(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("items.manage");
  const scope = await writeScope();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return;

  const parsed = JSON.parse(await file.text()) as { format?: string; items?: ImportItem[] };
  if (parsed.format && parsed.format !== "social-tracker.items")
    throw new Error("unsupported format");
  const incoming = Array.isArray(parsed.items) ? parsed.items : [];
  const rows = incoming
    .filter((item) => item.keyword && item.url && item.title)
    .map((item) => ({
      user_id: scope.ownerId,
      ...(scope.workspaceId ? { workspace_id: scope.workspaceId } : {}),
      keyword: item.keyword,
      source: item.source || "youtube",
      url: item.url,
      canonical_url: item.canonical_url || item.url,
      title: item.title,
      body: item.body ?? "",
      author: item.author ?? "",
      channel_url: item.channel_url ?? "",
      score: Number(item.score) || 0,
      metric: item.metric || "none",
      views: item.views ?? null,
      published: item.published || null,
      asset_path: item.asset || null,
    }));

  if (!rows.length) return;
  const { error } = await supabaseAdmin()
    .from("items")
    .upsert(rows, {
      onConflict: scope.workspaceId
        ? "workspace_id,keyword,canonical_url"
        : "user_id,keyword,canonical_url",
    });
  if (error) throw new Error(error.message);
  await flashToast("Items imported");
  revalidatePath("/live");
  revalidatePath("/live/items");
  revalidatePath("/live/settings");
}

/* ------------------------------------------------------------------ */
/* Business profile + quota (task-6). Profile saves never touch quota. */
/* ------------------------------------------------------------------ */

const BUSINESS_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะบันทึกข้อมูลธุรกิจได้";
const QUOTA_DENIED_TH = "สิทธิ์ไม่พอ — เฉพาะเจ้าของ workspace เท่านั้นที่กำหนดโควตาได้";

/**
 * Save the workspace business profile (editor and above).
 * Validation failures and viewer submits get a clear Thai toast and return —
 * never saves, never throws a page.
 */
export async function saveBusinessProfileAction(form: FormData): Promise<void> {
  assertWritable();
  try {
    await requireWorkspacePermission("items.manage");
  } catch {
    await flashToast(BUSINESS_DENIED_TH, "error");
    revalidatePath("/live/settings");
    return;
  }
  // Fail closed when the workspace scope cannot be resolved.
  await writeScope();
  // Lazy: settings/actions.ts is also loaded by auth tests with minimal mocks —
  // keep these deps out of the static graph (Next caches them after first load).
  const { validateBusinessProfile } = await import("./business-profile");
  const validation = validateBusinessProfile({
    business_name: form.get("business_name"),
    products: form.get("products"),
    audience: form.get("audience"),
    goals: form.get("goals"),
    competitors: form.get("competitors"),
    tone: form.get("tone"),
  });
  if (!validation.ok) {
    await flashToast(validation.error, "error");
    revalidatePath("/live/settings");
    return;
  }
  const { saveBusinessProfile } = await import("@/lib/ai/store");
  await saveBusinessProfile(validation.profile);
  await flashToast("บันทึกข้อมูลธุรกิจแล้ว");
  revalidatePath("/live/settings");
}

/**
 * Owner-only byte-cap setter: empty input clears back to unlimited (null).
 * Non-owners get a clear Thai toast and return — zero writes, never throws.
 */
export async function saveQuotaAction(form: FormData): Promise<void> {
  assertWritable();
  // Lazy (see above): keep these deps out of the static graph.
  const { getWorkspaceContext } = await import("@/lib/workspaces/context");
  const context = await getWorkspaceContext();
  if (!context.workspace?.isOwner) {
    await flashToast(QUOTA_DENIED_TH, "error");
    revalidatePath("/live/settings");
    return;
  }
  const { parseQuotaMB } = await import("./business-profile");
  const parsed = parseQuotaMB(form.get("quota_mb"));
  if (!parsed.ok) {
    await flashToast(parsed.error, "error");
    revalidatePath("/live/settings");
    return;
  }
  // Fail closed when the workspace scope cannot be resolved.
  await writeScope();
  const { saveQuotaBytes } = await import("@/lib/ai/store");
  await saveQuotaBytes(parsed.maxBytes);
  await flashToast(parsed.maxBytes == null ? "ยกเลิกเพดานโควตาแล้ว (ไม่จำกัด)" : "บันทึกเพดานโควตาแล้ว");
  revalidatePath("/live/settings");
}
