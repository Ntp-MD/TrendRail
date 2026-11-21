"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { assertDeviceForSession } from "@/lib/agent/devices";
import { validateDeviceScope } from "@/lib/agent/scope";
import { runInlineFetch } from "@/lib/collect/run-fetch";
import { createFetchJob } from "@/lib/data/jobs";
import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

/** stdlib Search Now channels the Vercel inline collector runs (no browser needed). */
const INLINE_SOURCES = new Set(["youtube", "gnews"]);

export async function enqueueFetch(form: FormData): Promise<void> {
  assertWritable();
  await requireWorkspacePermission("collect.run");
  const q = String(form.get("q") ?? "").trim();
  const profile = String(form.get("profile") ?? "").trim();
  if (!q && !profile) redirect("/live?error=keyword");

  const mode = String(form.get("mode") ?? "public");
  const max_age_days = Number(form.get("fresh") ?? 30) || 0;
  const sources = form.getAll("src").map(String);
  // Resolve one scope before the job exists: an explicit keyword wins over a selected
  // profile, matching resolveScope on the research pages. Dispatch, inline collection and
  // the job payload then all describe the same collection.
  const byProfile = !q && Boolean(profile);
  const executionTarget: "server" | "device" =
    String(form.get("executionTarget") ?? "server") === "device" ? "device" : "server";
  const deviceId = String(form.get("deviceId") ?? "").trim();
  if (executionTarget === "device") {
    if (!isDeviceAgentEnabled()) redirect("/live?error=device_disabled");
    const check = validateDeviceScope({
      executionTarget,
      kind: "fetch",
      keyword: q,
      profileId: byProfile ? profile : undefined,
      sources,
    });
    if (!check.ok) redirect(`/live?error=${check.reason}`);
    if (!deviceId) redirect("/live?error=device_required");
    const scope = await writeScope();
    await assertDeviceForSession(
      deviceId,
      {
        userId: scope.ownerId,
        workspaceId: scope.workspaceId,
        membershipActive: Boolean(scope.workspaceId),
        isOwner: true,
      },
      async (id) => {
        const { data } = await supabaseAdmin()
          .from("agent_devices")
          .select("id,label,user_id,workspace_id,paused,revoked_at,last_seen_at,app_version")
          .eq("id", id)
          .maybeSingle();
        return data
          ? {
              id: String(data.id),
              label: String(data.label ?? ""),
              ownerUserId: String(data.user_id ?? ""),
              workspaceId: String(data.workspace_id ?? ""),
              paused: Boolean(data.paused),
              revoked: Boolean(data.revoked_at),
              lastSeenAt: typeof data.last_seen_at === "string" ? data.last_seen_at : null,
              appVersion: String(data.app_version ?? ""),
              sources: [],
            }
          : null;
      },
    );
  }
  const payload = byProfile
    ? {
        profile_id: profile,
        mode,
        max_age_days,
        execution_target: executionTarget,
        device_id: deviceId || null,
      }
    : {
        q,
        sources,
        mode,
        max_age_days,
        execution_target: executionTarget,
        device_id: deviceId || null,
      };

  let id: number;
  try {
    id = await createFetchJob(payload);
  } catch {
    redirect("/live?error=jobs_table");
  }
  logEvent("collect_started", {
    kind: "fetch",
    hasKeyword: Boolean(q),
    hasProfile: Boolean(profile),
  });

  // Keyword-based fetches with stdlib sources run inline on Vercel: after the redirect
  // response is flushed, `after()` collects YouTube/GNews, writes items and flips the job
  // to done — so the `?job=<id>` poll shows progress without a local worker. Profile
  // fetches and any Playwright sources still go through the external worker unchanged.
  if (
    executionTarget !== "device" &&
    !byProfile &&
    q &&
    sources.some((source) => INLINE_SOURCES.has(source))
  ) {
    // Capture the write scope in request context: after() runs outside it. The inline
    // collector needs both ids to stamp items.user_id (NOT NULL) and items.workspace_id.
    const scope = await writeScope();
    after(async () => {
      await runInlineFetch({
        jobId: id,
        q,
        sources,
        maxAgeDays: max_age_days,
        workspaceId: scope.workspaceId,
        ownerId: scope.ownerId,
      });
    });
  }

  await flashToast("Collect queued");
  revalidatePath("/live");
  redirect(`/live?job=${id}`);
}
