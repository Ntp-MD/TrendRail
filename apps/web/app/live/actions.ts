"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { assertDeviceForSession } from "@/lib/agent/devices";
import { validateDeviceScope } from "@/lib/agent/scope";
import {
  canRunHostedFetch,
  HOSTED_FETCH_STEP_LIMIT,
  runInlineFetch,
} from "@/lib/collect/run-fetch";
import { createFetchJob, type FetchPayload } from "@/lib/data/jobs";
import { listProfiles } from "@/lib/data/live";
import { getSearchSources } from "@/lib/data/search-sources";
import { canSearchSources } from "@/lib/data/sources";
import { logEvent } from "@/lib/log-event";
import { supabaseAdmin } from "@/lib/supabase/server";
import { flashToast } from "@/lib/toast";
import { assertWritable } from "@/lib/variant";
import { requireActorId, requireWorkspacePermission, writeScope } from "@/lib/workspaces/scoped";

export type FetchFailure = {
  field: "q" | "sources" | "executionTarget" | "deviceId" | "submit";
  message: string;
};

export type FetchResult = FetchFailure | { jobId: number };

/** Inline sources the local `/api/fetch` worker actually runs beside the ad collectors. */
const LOCAL_WORKER_FETCH_SOURCES = new Set(["youtube", "gnews"]);

export async function enqueueFetch(
  _previous: FetchResult | null,
  form: FormData,
): Promise<FetchResult> {
  assertWritable();
  try {
    await requireWorkspacePermission("collect.run");
  } catch {
    return { field: "submit", message: "ไม่สามารถยืนยันสิทธิ์เก็บข้อมูลในพื้นที่ทำงานนี้ได้ · Collection permission could not be verified for this workspace" };
  }
  const q = String(form.get("q") ?? "").trim();
  const profile = String(form.get("profile") ?? "").trim();
  if (!q && !profile) return { field: "q", message: "พิมพ์คีย์เวิร์ดหรือเลือกโปรไฟล์ก่อนค้นหา · Enter a keyword or select a profile before searching" };

  const mode = String(form.get("mode") ?? "public");
  const max_age_days = Number(form.get("fresh") ?? 30) || 0;
  const sources = form.getAll("src").map(String);
  // Resolve one scope before the job exists: an explicit keyword wins over a selected
  // profile, matching resolveScope on the research pages. Dispatch, inline collection and
  // the job payload then all describe the same collection.
  const byProfile = !q && Boolean(profile);
  if (!byProfile && !sources.length)
    return { field: "sources", message: "เลือกแหล่งข่าวอย่างน้อยหนึ่งช่องทาง · Select at least one source" };
  // "server" in the form means the hosted runner unless the source selection can only
  // run on the local browser worker; the final target is resolved after sources load.
  const deviceRequested = String(form.get("executionTarget") ?? "server") === "device";
  if (!deviceRequested && mode !== "public") {
    return { field: "executionTarget", message: "เลือกเว็บสาธารณะสำหรับการค้นหาบนเซิร์ฟเวอร์ · Select the public web for server searches" };
  }
  const deviceId = String(form.get("deviceId") ?? "").trim();
  if (deviceRequested) {
    if (!isDeviceAgentEnabled())
      return { field: "executionTarget", message: "การเก็บผ่านอุปกรณ์ถูกปิดไว้ชั่วคราว · Device-based collection is temporarily disabled" };
    const check = validateDeviceScope({
      executionTarget: "device",
      kind: "fetch",
      keyword: q,
      profileId: byProfile ? profile : undefined,
      sources,
    });
    if (!check.ok) {
      if (check.reason === "single_source")
        return { field: "sources", message: "งานบนอุปกรณ์ต้องเลือกแหล่งข่าวหนึ่งช่องทาง · Select exactly one source for a device search" };
      if (check.reason === "unsupported_source")
        return { field: "sources", message: "แหล่งข่าวนี้ไม่รองรับบนอุปกรณ์ เลือกแหล่งอื่นหรือรันบนเซิร์ฟเวอร์ · This source is not supported on devices. Choose another source or run on the server" };
      return { field: "q", message: "งานบนอุปกรณ์ต้องใช้คีย์เวิร์ดเดียว หากต้องการใช้โปรไฟล์ให้เลือกเซิร์ฟเวอร์ · Enter one keyword for a device search, or select the server to use a profile" };
    }
    if (!deviceId) return { field: "deviceId", message: "เลือกอุปกรณ์ก่อนค้นหา · Select a device before searching" };
    const scope = await writeScope();
    try {
      const actorId = typeof requireActorId === "function" ? await requireActorId() : scope.ownerId;
      await assertDeviceForSession(
        deviceId,
        {
          userId: actorId,
          workspaceId: scope.workspaceId,
          membershipActive: Boolean(scope.workspaceId),
          isOwner: actorId === scope.ownerId,
        },
        async (id) => {
          const { data } = await supabaseAdmin()
            .from("agent_devices")
            .select("id,label,user_id,workspace_id,paused,revoked_at,last_seen_at,app_version")
            .eq("id", id)
            .maybeSingle();
          if (!data) return null;
          if (data.paused || data.revoked_at) throw new Error("Device unavailable");
          return {
            id: String(data.id),
            label: String(data.label ?? ""),
            ownerUserId: String(data.user_id ?? ""),
            workspaceId: String(data.workspace_id ?? ""),
            paused: Boolean(data.paused),
            revoked: Boolean(data.revoked_at),
            lastSeenAt: typeof data.last_seen_at === "string" ? data.last_seen_at : null,
            appVersion: String(data.app_version ?? ""),
            sources: [],
          };
        },
      );
    } catch {
      return { field: "deviceId", message: "ใช้อุปกรณ์นี้ไม่ได้ในขณะนี้ เลือกอุปกรณ์อื่นหรือรันบนเซิร์ฟเวอร์ · This device is unavailable. Choose another device or run on the server" };
    }
  }
  let executionTarget: "server" | "device" | "hosted" = deviceRequested ? "device" : "hosted";
  // Set only after the local source list is validated below.
  let localPublicAds = false;
  let id: number;
  let selectedSources: string[];
  let keywords: string[];
  let scope: Awaited<ReturnType<typeof writeScope>>;
  try {
    scope = await writeScope();
    const [{ pickerList, localBrowserSources = [] }, profiles] = await Promise.all([
      getSearchSources(scope.workspaceId),
      byProfile ? listProfiles() : [],
    ]);
    const matchedProfile = byProfile
      ? profiles.find((row) => String(row.id ?? row.name) === profile)
      : undefined;
    selectedSources = byProfile ? (matchedProfile?.sources ?? []) : sources;
    keywords = byProfile
      ? (matchedProfile?.keywords ?? []).map((entry) => entry.trim()).filter(Boolean)
      : [q];
    if (!canSearchSources(selectedSources, pickerList)) {
      revalidatePath("/live");
      return { field: "sources", message: "แหล่งข่าวที่เลือกไม่พร้อมค้นหา กรุณาเลือกใหม่ · The selected source is not available for searching. Please select again" };
    }
    const localBrowser = new Set<string>(localBrowserSources);
    const localPublicAd = selectedSources.some((source) => localBrowser.has(source));
    // Device jobs keep their own contract; public ad selections leave the hosted path
    // for the local `server` queue so the existing browser worker can claim them.
    executionTarget = deviceRequested
      ? "device"
      : localPublicAd && mode === "public"
        ? "server"
        : "hosted";
    if (executionTarget === "server") {
      // The local worker has no Google Trends/Wikipedia fetch path and TikTok social is
      // retired. Reject a mixed scope before enqueue rather than silently dropping a source.
      const unsupported = selectedSources.some(
        (source) => !LOCAL_WORKER_FETCH_SOURCES.has(source) && !localBrowser.has(source),
      );
      if (unsupported) {
        return {
          field: "sources",
          message:
            "งานบนเซิร์ฟเวอร์ local รองรับเฉพาะ YouTube, Google News และโฆษณาสาธารณะ Facebook/TikTok · Local server jobs support only YouTube, Google News, and public Facebook/TikTok ads",
        };
      }
      // The local worker claims by workspace; refuse to queue an Ads job that its exact
      // configured workspace cannot see.
      const workerWorkspaceId = (process.env.WORKER_WORKSPACE_ID ?? "").trim();
      if (!workerWorkspaceId || workerWorkspaceId !== scope.workspaceId) {
        return {
          field: "submit",
          message: "งาน Ads local ต้องตั้งค่า WORKER_WORKSPACE_ID ให้ตรงกับพื้นที่ทำงานนี้ก่อนค้นหา · Local Ads jobs require WORKER_WORKSPACE_ID to match this workspace before searching",
        };
      }
      // Internal routing marker: the local worker claims and recovers only these jobs.
      localPublicAds = true;
    }
    if (
      (executionTarget === "hosted" || executionTarget === "server") &&
      keywords.length * selectedSources.length > HOSTED_FETCH_STEP_LIMIT
    ) {
      return {
        field: "sources",
        message: "ลดจำนวนคีย์เวิร์ดหรือแหล่งค้นหาในโปรไฟล์ แล้วลองอีกครั้ง · Reduce the number of keywords or sources in the profile and try again",
      };
    }
    if (executionTarget === "hosted" && !canRunHostedFetch(keywords, selectedSources)) {
      return { field: "sources", message: "เลือกแหล่งที่ค้นหาบนเว็บได้ หรือตรวจคีย์เวิร์ดในโปรไฟล์แล้วลองใหม่ · Choose a web-searchable source, or check the keywords in the profile and try again" };
    }

    const payload: FetchPayload = byProfile
      ? {
          profile_id: profile,
          mode,
          max_age_days,
          execution_target: executionTarget,
          device_id: deviceId || null,
          ...(localPublicAds ? { local_public_ads: true } : {}),
        }
      : {
          q,
          sources: selectedSources,
          mode,
          max_age_days,
          execution_target: executionTarget,
          device_id: deviceId || null,
          ...(localPublicAds ? { local_public_ads: true } : {}),
        };
    id = await createFetchJob(payload);
  } catch {
    return { field: "submit", message: "เพิ่มงานเข้าคิวไม่สำเร็จ กรุณาลองอีกครั้ง · Could not add this search to the queue. Try again" };
  }
  logEvent("collect_started", {
    kind: "fetch",
    hasKeyword: Boolean(q),
    hasProfile: Boolean(profile),
  });

  if (executionTarget === "hosted") {
    after(async () => {
      await runInlineFetch({
        jobId: id,
        q: keywords[0],
        ...(byProfile ? { keywords, profileId: profile } : {}),
        sources: selectedSources,
        maxAgeDays: max_age_days,
        workspaceId: scope.workspaceId,
        ownerId: scope.ownerId,
        executionTarget,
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
