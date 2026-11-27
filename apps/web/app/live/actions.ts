"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { assertDeviceForSession } from "@/lib/agent/devices";
import { validateDeviceScope } from "@/lib/agent/scope";
import { runInlineFetch } from "@/lib/collect/run-fetch";
import { createFetchJob } from "@/lib/data/jobs";
import { listProfiles } from "@/lib/data/live";
import { getSearchSources } from "@/lib/data/search-sources";
import { canSearchSources, isInlineSource } from "@/lib/data/sources";
import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

export type FetchFailure = {
  field: "q" | "sources" | "executionTarget" | "deviceId" | "submit";
  message: string;
};

export type FetchResult = FetchFailure | { jobId: number };

export async function enqueueFetch(
  _previous: FetchResult | null,
  form: FormData,
): Promise<FetchResult> {
  assertWritable();
  try {
    await requireWorkspacePermission("collect.run");
  } catch {
    return { field: "submit", message: "ไม่สามารถยืนยันสิทธิ์เก็บข้อมูลในพื้นที่ทำงานนี้ได้" };
  }
  const q = String(form.get("q") ?? "").trim();
  const profile = String(form.get("profile") ?? "").trim();
  if (!q && !profile) return { field: "q", message: "พิมพ์คีย์เวิร์ดหรือเลือกโปรไฟล์ก่อนค้นหา" };

  const mode = String(form.get("mode") ?? "public");
  const max_age_days = Number(form.get("fresh") ?? 30) || 0;
  const sources = form.getAll("src").map(String);
  // Resolve one scope before the job exists: an explicit keyword wins over a selected
  // profile, matching resolveScope on the research pages. Dispatch, inline collection and
  // the job payload then all describe the same collection.
  const byProfile = !q && Boolean(profile);
  if (!byProfile && !sources.length)
    return { field: "sources", message: "เลือกแหล่งข่าวอย่างน้อยหนึ่งช่องทาง" };
  const executionTarget: "server" | "device" =
    String(form.get("executionTarget") ?? "server") === "device" ? "device" : "server";
  const deviceId = String(form.get("deviceId") ?? "").trim();
  if (executionTarget === "device") {
    if (!isDeviceAgentEnabled())
      return { field: "executionTarget", message: "การเก็บผ่านอุปกรณ์ถูกปิดไว้ชั่วคราว" };
    const check = validateDeviceScope({
      executionTarget,
      kind: "fetch",
      keyword: q,
      profileId: byProfile ? profile : undefined,
      sources,
    });
    if (!check.ok) {
      if (check.reason === "single_source")
        return { field: "sources", message: "งานบนอุปกรณ์ต้องเลือกแหล่งข่าวหนึ่งช่องทาง" };
      if (check.reason === "unsupported_source")
        return { field: "sources", message: "แหล่งข่าวนี้ไม่รองรับบนอุปกรณ์ เลือกแหล่งอื่นหรือรันบนเซิร์ฟเวอร์" };
      return { field: "q", message: "งานบนอุปกรณ์ต้องใช้คีย์เวิร์ดเดียว หากต้องการใช้โปรไฟล์ให้เลือกเซิร์ฟเวอร์" };
    }
    if (!deviceId) return { field: "deviceId", message: "เลือกอุปกรณ์ก่อนค้นหา" };
    const scope = await writeScope();
    try {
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
    } catch {
      return { field: "deviceId", message: "ใช้อุปกรณ์นี้ไม่ได้ในขณะนี้ เลือกอุปกรณ์อื่นหรือรันบนเซิร์ฟเวอร์" };
    }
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
  let matchedProfile: { keywords?: string[]; sources?: string[] } | undefined;
  try {
    const { workspaceId } = await writeScope();
    const [{ pickerList }, profiles] = await Promise.all([
      getSearchSources(workspaceId),
      byProfile ? listProfiles() : [],
    ]);
    matchedProfile = byProfile
      ? profiles.find((row) => String(row.id ?? row.name) === profile)
      : undefined;
    const selected = byProfile ? matchedProfile?.sources : sources;
    if (!canSearchSources(selected, pickerList)) {
      revalidatePath("/live");
      return { field: "sources", message: "แหล่งข่าวที่เลือกไม่พร้อมค้นหา กรุณาเลือกใหม่" };
    }
    id = await createFetchJob(payload);
  } catch {
    return { field: "submit", message: "เพิ่มงานเข้าคิวไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
  logEvent("collect_started", {
    kind: "fetch",
    hasKeyword: Boolean(q),
    hasProfile: Boolean(profile),
  });

  // Keyword-based and keyword-bearing profile fetches with stdlib/web sources run inline on Vercel:
  // after the redirect response is flushed, `after()` collects web channels, writes items and flips
  // the job to done — handing any remaining Playwright sources back to the external worker.
  const profileKeywords = (matchedProfile?.keywords ?? [])
    .map((entry) => entry.trim())
    .filter(Boolean);
  const profileSources = matchedProfile?.sources ?? [];
  if (executionTarget !== "device" && !byProfile && q && sources.some(isInlineSource)) {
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
  } else if (
    executionTarget !== "device" &&
    byProfile &&
    profileKeywords.length > 0 &&
    profileSources.some(isInlineSource)
  ) {
    const scope = await writeScope();
    after(async () => {
      await runInlineFetch({
        jobId: id,
        q: profileKeywords[0],
        keywords: profileKeywords,
        profileId: profile,
        sources: profileSources,
        maxAgeDays: max_age_days,
        workspaceId: scope.workspaceId,
        ownerId: scope.ownerId,
      });
    });
  }

  if (form.get("receipt") === "1") {
    revalidatePath("/live");
    return { jobId: id };
  }
  await flashToast("Collect queued");
  revalidatePath("/live");
  redirect(`/live?job=${id}`);
}
