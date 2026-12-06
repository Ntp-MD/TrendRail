import Link from "next/link";
import { redirect } from "next/navigation";

import { T } from "@/components/i18n/language-provider";
import { AgentDevices } from "@/components/live/agent-devices";
import { BrainSettings } from "@/components/live/brain-settings";
import { ConfirmForm } from "@/components/live/confirm-form";
import { ProcessForm } from "@/components/live/process-form";
import { ProfileCollect } from "@/components/live/profile-collect";
import { QueueHistory, QueueJobs } from "@/components/live/queue-jobs";
import { QueueRefresh } from "@/components/live/queue-refresh";
import { WorkerStatus } from "@/components/live/worker-log-overlay";
import { WorkspaceAdmin } from "@/components/live/workspace-admin";
import { SubmitButton } from "@/components/submit-button";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { listAgentDevices } from "@/lib/agent/device-store";
import { type AgentDevice, listDevicesForSession } from "@/lib/agent/devices";
import { describeServerLlm } from "@/lib/ai/adapters/server";
import { readQuota } from "@/lib/ai/quota";
import { readBusinessProfileResult } from "@/lib/ai/store";
import { isOwner } from "@/lib/auth/owner";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { listCompetitors } from "@/lib/data/competitors";
import { getCounts } from "@/lib/data/counts";
import { deviceWaitReason, getQueueHealth, listRecentJobs, type RecentJob } from "@/lib/data/jobs";
import { getSampleMetadata, listProfiles, sourceLabel } from "@/lib/data/live";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { readRailMemory } from "@/lib/rail/memory";
import { resolveSettingsSection } from "@/lib/settings-section";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isOpenAccess, isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";

import {
  cancelJob,
  createProfile,
  deleteProfile,
  discardJob,
  importItems,
  pruneOld,
  saveBusinessProfileAction,
  updateOwnPassword,
} from "./actions";
import {
  addCompetitorAction,
  deleteCompetitorAction,
  toggleCompetitorConfirmAction,
} from "./competitor-actions";
import { clearRailMemoryAction, setRailMemoryEnabled } from "./memory-actions";

export const dynamic = "force-dynamic";

async function getRailMemoryEnabled(workspaceId: string): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin()
      .from("workspaces")
      .select("rail_memory_enabled")
      .eq("id", workspaceId)
      .maybeSingle();
    return (
      !error && (data as { rail_memory_enabled?: boolean } | null)?.rail_memory_enabled === true
    );
  } catch {
    return false;
  }
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    section?: string;
    collect?: string;
    cancel?: string;
    error?: string;
    workspaceInvite?: string;
    accountInvite?: string;
    shareLink?: string;
    workspaceError?: string;
    workspaceArchived?: string;
    workspaceRestored?: string;
    workspaceRenamed?: string;
    workspaceDeleted?: string;
    passwordSet?: string;
    passwordError?: string;
  }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const writable = isWritable();
  const deviceAgentEnabled = isDeviceAgentEnabled();
  const requestedSection = resolveSettingsSection(sp.section, {
    passwordSet: sp.passwordSet,
    passwordError: sp.passwordError,
    workspaceInvite: sp.workspaceInvite,
    accountInvite: sp.accountInvite,
    workspaceError: sp.workspaceError,
    workspaceArchived: sp.workspaceArchived,
    workspaceRestored: sp.workspaceRestored,
    workspaceRenamed: sp.workspaceRenamed,
    workspaceDeleted: sp.workspaceDeleted,
    shareLink: sp.shareLink,
    collect: sp.collect,
    cancel: sp.cancel,
    error: sp.error,
  });
  // A requested Devices section is focused whenever the Devices tab is offered, which
  // includes workspaces with a paired device while the device runtime is disabled. With
  // nothing to manage it falls back to the full page below instead of an empty section.
  const section = requestedSection;
  const isFallback = section === null;
  const showsAccount = isFallback || section === "account";
  const showsWorkspace = isFallback || section === "workspace" || section === "share";
  const showsProfiles = isFallback || section === "profiles";
  const showsJobs = isFallback || section === "jobs";
  const showsData = isFallback || section === "data";
  const showsBusiness = isFallback || section === "business";
  const showsBrain = isFallback || section === "brain";
  const showsDevices = isFallback || section === "devices";

  // Shared per-request verified user (same read as the shell and workspace context),
  // started alongside the section reads instead of after them. Profiles + Data read the
  // shared profiles reader and the narrow sample metadata instead of a full summary.
  const needsProfiles = isFallback || section === "profiles";
  const needsSources = isFallback || section === "data";
  const [profiles, metadata, counts, verified, profileResult, brainQuota, competitors] =
    await Promise.all([
      needsProfiles
        ? listProfiles().catch(() => [])
        : Promise.resolve([] as Awaited<ReturnType<typeof listProfiles>>),
      needsSources
        ? getSampleMetadata()
        : Promise.resolve(null as Awaited<ReturnType<typeof getSampleMetadata>> | null),
      isFallback || section === "data" ? getCounts() : Promise.resolve(null),
      getVerifiedUser(),
      showsBusiness ? readBusinessProfileResult() : Promise.resolve(null),
      showsBrain ? readQuota().catch((): null => null) : Promise.resolve(null),
      showsBrain ? listCompetitors().catch(() => []) : Promise.resolve([]),
    ]);
  const workspaceContext =
    showsWorkspace ||
    section === "data" ||
    section === "profiles" ||
    section === "jobs" ||
    section === "business" ||
    section === "brain" ||
    section === "devices"
      ? await getWorkspaceContext()
      : null;
  const caps = workspaceCapabilities(workspaceContext?.workspace ?? null, writable);
  const canViewJobs = caps.collect || (writable && !workspaceContext?.enabled);
  const canManageItems = caps.manageItems || (writable && !workspaceContext?.enabled);
  const canManageSources = caps.manageSources || (writable && !workspaceContext?.enabled);
  const canExportData = caps.exportData || (writable && !workspaceContext?.enabled);
  const displayedWorkspace = workspaceContext?.workspace;

  let jobs: RecentJob[] = [];
  let jobsUnavailable = false;
  let jobsCheckedAt: string | null = null;
  let heartbeatUnavailable = false;
  let queueHealth: Awaited<ReturnType<typeof getQueueHealth>> = {
    workers: [],
    online: false,
    lastSeen: null,
    progress: { lastJobId: null, lastJobKind: null, lastJobAt: null, lastJobStatus: null },
  };
  if ((isFallback || section === "jobs") && canViewJobs) {
    try {
      jobs = await listRecentJobs(5);
      jobsCheckedAt = new Date().toISOString();
    } catch {
      // The jobs migration may not be applied yet; keep the rest of Settings usable.
      jobsUnavailable = true;
    }
    try {
      queueHealth = await getQueueHealth();
    } catch {
      heartbeatUnavailable = true;
    }
  }

  const accountName: string = verified.name || "—";
  const accountEmail = verified.email || "—";
  const accountId = verified.id;

  let memoryEnabled = false;
  let memories: Array<{
    id: string;
    kind: "summary" | "preference";
    content: string;
    expiresAt: string;
  }> = [];
  if (showsBrain && workspaceContext?.workspace?.workspaceId && accountId) {
    const [enabled, memory] = await Promise.all([
      getRailMemoryEnabled(workspaceContext.workspace.workspaceId),
      readRailMemory({
        workspaceId: workspaceContext.workspace.workspaceId,
        accountId,
        query: "",
        limit: 20,
      }).catch(() => ({ ok: false as const, code: "unavailable" as const })),
    ]);
    memoryEnabled = enabled;
    if (memory.ok) {
      memories = memory.evidence.map((item) => ({
        id: item.sourceId,
        kind: item.metadata?.kind === "preference" ? "preference" : "summary",
        content: item.content,
        expiresAt: String(item.metadata?.expiresAt ?? ""),
      }));
    }
  }

  const deviceSession = {
    userId: accountId ?? "",
    workspaceId: workspaceContext?.workspace?.workspaceId ?? null,
    membershipActive: Boolean(workspaceContext?.workspace),
    isOwner: Boolean(workspaceContext?.workspace?.isOwner),
  };
  // Device rows feed the manager and the queue's assigned-device attribution.
  const devices: AgentDevice[] =
    showsDevices || (showsJobs && canViewJobs)
      ? await listDevicesForSession({
          list: listAgentDevices,
          session: deviceSession,
        })
      : [];

  // Attach the assigned device's own heartbeat/readiness to device jobs. The owner
  // worker heartbeat is never consulted: an offline device is a waiting job, not running.
  if (section === "devices" && !deviceAgentEnabled && devices.length === 0) {
    redirect("/live/settings");
  }

  const devicesById = new Map(devices.map((device) => [device.id, device]));
  if (jobs.some((job) => job.execution_target === "device")) {
    const now = Date.now();
    jobs = jobs.map((job) => {
      if (job.execution_target !== "device") return job;
      const device = job.device_id ? devicesById.get(job.device_id) : undefined;
      const snapshot = device
        ? {
            id: device.id,
            label: device.label,
            paused: device.paused,
            revoked: device.revoked,
            lastSeenAt: device.lastSeenAt,
            sources: device.sources,
          }
        : null;
      const withDevice: RecentJob = { ...job, device: snapshot };
      return { ...withDevice, device_wait: deviceWaitReason(withDevice, now) };
    });
  }

  const systemOwner = isOwner(accountId);
  const workspaceRole = workspaceContext?.workspace
    ? workspaceContext.workspace.isOwner
      ? tr(lang, "เจ้าของพื้นที่ทำงาน")
      : tr(lang, workspaceContext.workspace.roleName ?? "สมาชิก")
    : null;
  const ownerLabel = systemOwner
    ? tr(lang, "เจ้าของระบบ")
    : (workspaceRole ?? (accountEmail !== "—" ? tr(lang, "สมาชิกที่ได้รับเชิญ") : "—"));

  const businessProfile = profileResult?.status === "ok" ? profileResult.value : null;
  const businessUpdatedAt = profileResult?.status === "ok" ? profileResult.updatedAt : null;
  const businessUpdatedLabel = ((): string | null => {
    if (!businessUpdatedAt) return null;
    const parsed = new Date(businessUpdatedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString(lang === "th" ? "th-TH" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  })();
  const businessFilled = [
    businessProfile?.business_name,
    businessProfile?.products,
    businessProfile?.audience,
    businessProfile?.market,
    businessProfile?.goals,
    businessProfile?.competitors,
  ].filter(Boolean).length;

  return (
    <section className="page active" id="page-settings">
      <div className="workspace-body">
          {showsAccount ? (
            <>
              <section
                className="card account-card settings-panel"
                id="account"
                aria-labelledby="settings-account-title"
              >
                <div className="card-head">
                  <div className="card-head-title">
                    <span className="card-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8" r="4" />
                        <path d="M5 20a7 7 0 0 1 14 0" />
                      </svg>
                    </span>
                    <div className="card-title-copy">
                      <h2 id="settings-account-title">
                        <T th="บัญชี" />
                      </h2>
                      <p className="card-sub">
                        <T th="ข้อมูลบัญชีและสิทธิ์ในพื้นที่ทำงานปัจจุบัน" />
                      </p>
                    </div>
                  </div>
                  {!writable ? (
                    <span className="pill pill-gray">
                      <T th="อ่านอย่างเดียว" />
                    </span>
                  ) : null}
                  {workspaceContext?.memberships ? (
                    <span className="pill pill-blue">
                      {workspaceContext.memberships.length} <T th="พื้นที่ทำงาน" />
                    </span>
                  ) : null}
                </div>
                <dl className="account-grid">
                  <div>
                    <dt className="account-label">
                      <T th="ชื่อผู้ใช้" />
                    </dt>
                    <dd className="account-value">{accountName}</dd>
                  </div>
                  <div>
                    <dt className="account-label">
                      <T th="อีเมล" />
                    </dt>
                    <dd className="account-value">{accountEmail}</dd>
                  </div>
                  <div>
                    <dt className="account-label">
                      <T th="สิทธิ์เข้าถึง" />
                    </dt>
                    <dd className="account-value">{ownerLabel}</dd>
                  </div>
                </dl>
                <p className="account-note">
                  {systemOwner ? (
                    <T th="คุณเป็นเจ้าของพื้นที่ทำงานและข้อมูลทั้งหมด" />
                  ) : (
                    <T th="สมาชิกที่ได้รับเชิญจะใช้พื้นที่ทำงานและข้อมูลนี้ร่วมกัน" />
                  )}
                </p>
              </section>

              {!isOpenAccess() ? (
                <section
                  className="card settings-panel"
                  id="password"
                  aria-labelledby="settings-password-title"
                >
                  <div className="card-head">
                    <div className="card-head-title">
                      <span className="card-icon" aria-hidden="true">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                        >
                          <rect x="4" y="11" width="16" height="9" rx="2" />
                          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                        </svg>
                      </span>
                      <div className="card-title-copy">
                        <h2 id="settings-password-title">
                          <T th="รหัสผ่านเข้าสู่ระบบ" />
                        </h2>
                        <p className="card-sub">
                          <T th="ตั้งค่ารหัสผ่านสำหรับเข้าสู่ระบบบัญชีนี้" />
                        </p>
                      </div>
                    </div>
                    <span className="pill pill-gray">
                      <T th="ปิดการเข้าสู่ระบบด้วย magic-link ชั่วคราว" />
                    </span>
                  </div>
                  {sp.passwordSet ? (
                    <p className="notice notice-ok" role="status">
                      <T th="อัปเดตรหัสผ่านแล้ว" />
                    </p>
                  ) : null}
                  {sp.passwordError ? (
                    <p className="status err" role="alert">
                      {sp.passwordError === "confirm" ? (
                        <T th="รหัสผ่านทั้งสองช่องไม่ตรงกัน" />
                      ) : sp.passwordError === "length" ? (
                        <T th="รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" />
                      ) : (
                        <T th="ไม่สามารถอัปเดตรหัสผ่านได้ กรุณาลองใหม่" />
                      )}
                    </p>
                  ) : null}
                  {!writable ? (
                    <p className="account-note">
                      <T th="การเปลี่ยนรหัสผ่านปิดใช้งานในโหมดอ่านอย่างเดียว" />
                    </p>
                  ) : null}
                  <form
                    action={updateOwnPassword}
                    className="workspace-form settings-password-form"
                  >
                    <label>
                      <T th="รหัสผ่านใหม่" />
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        disabled={!writable}
                      />
                    </label>
                    <label>
                      <T th="ยืนยันรหัสผ่าน" />
                      <input
                        name="confirm"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        disabled={!writable}
                      />
                    </label>
                    <SubmitButton pendingTh="กำลังบันทึก…" disabled={!writable}>
                      <T th="บันทึกรหัสผ่าน" />
                    </SubmitButton>
                  </form>
                </section>
              ) : null}
            </>
          ) : null}

          {section === "share" && !caps.manageShares ? (
            <section className="card settings-panel" aria-labelledby="settings-share-title">
              <div className="card-head">
                <div className="card-head-title">
                  <span className="card-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
                    </svg>
                  </span>
                  <div className="card-title-copy">
                    <h2 id="settings-share-title">
                      <T th="แชร์ให้ลูกค้า" />
                    </h2>
                    <p className="card-sub">
                      <T th="แชร์แบบอ่านอย่างเดียวให้ลูกค้า" />
                    </p>
                  </div>
                </div>
              </div>
              <div className="empty">
                <T th="คุณไม่มีสิทธิ์จัดการลิงก์แชร์ในพื้นที่ทำงานนี้" />
              </div>
            </section>
          ) : null}

          {section === "workspace" && (!displayedWorkspace || !workspaceContext?.enabled) ? (
            <section className="card settings-panel" aria-labelledby="settings-workspace-title">
              <div className="card-head">
                <div className="card-head-title">
                  <span className="card-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <path d="M3 7h18M3 7v12h18V7M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </span>
                  <div className="card-title-copy">
                    <h2 id="settings-workspace-title">
                      <T th="พื้นที่ทำงาน" />
                    </h2>
                    <p className="card-sub">
                      {lang === "th"
                        ? "โหมด open access ใช้พื้นที่ทำงานร่วมกันหนึ่งพื้นที่"
                        : "Open access uses one shared workspace."}
                    </p>
                  </div>
                </div>
              </div>
              <div className="empty">
                <T th="การจัดการ workspace ไม่พร้อมใช้งานในโหมด open access นี้" />
              </div>
            </section>
          ) : null}

          {showsWorkspace && displayedWorkspace && workspaceContext?.enabled ? (
            <WorkspaceAdmin
              focus={
                section === "share" ? "share" : section === "workspace" ? "workspace" : undefined
              }
              workspace={displayedWorkspace}
              memberships={workspaceContext?.memberships ?? []}
              accountId={workspaceContext?.accountId ?? null}
              platformOwner={systemOwner}
              generatedWorkspaceInvite={sp.workspaceInvite}
              generatedAccountInvite={sp.accountInvite}
              shareLink={sp.shareLink}
              workspaceError={sp.workspaceError}
              workspaceArchived={sp.workspaceArchived}
              workspaceRestored={sp.workspaceRestored}
              workspaceRenamed={sp.workspaceRenamed}
              workspaceDeleted={sp.workspaceDeleted}
            />
          ) : null}

          {showsProfiles ? (
            <section className="card settings-panel" aria-labelledby="settings-profiles-title">
              <div className="card-head">
                <div className="card-head-title">
                  <span className="card-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                  </span>
                  <div className="card-title-copy">
                    <h2 id="settings-profiles-title">
                      <T th="โปรไฟล์คำค้น" />
                    </h2>
                    <p className="card-sub">
                      <T th="โปรไฟล์คีย์เวิร์ดที่ใช้เก็บข้อมูลซ้ำเป็นประจำ" />
                    </p>
                  </div>
                </div>
                <div className="settings-profile-totals">
                  <span className="chart-note">
                    {trTemplate(lang, "บันทึกไว้ {count} โปรไฟล์", {
                      count: profiles.length.toLocaleString(lang),
                    })}
                  </span>
                  <Link href="/live/terms">
                    <T th="คีย์เวิร์ดทั้งหมด" />{" "}
                    <b>
                      {profiles
                        .reduce((sum, profile) => sum + (profile.keywords?.length ?? 0), 0)
                        .toLocaleString(lang)}
                    </b>
                  </Link>
                </div>
              </div>
              {profiles.length ? (
                <div className="tbl-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">
                          <T th="โปรไฟล์" />
                        </th>
                        <th scope="col">
                          <T th="คีย์เวิร์ดหลัก" />
                        </th>
                        <th scope="col">
                          <T th="แหล่งข่าว" />
                        </th>
                        <th scope="col">
                          <T th="การจัดการ" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {profiles.map((profile) => (
                        <tr key={profile.id ?? profile.name}>
                          <td>
                            <Link
                              className="profile-inspect"
                              href={`/live?profile=${encodeURIComponent(String(profile.id ?? profile.name))}`}
                            >
                              {profile.name}
                            </Link>
                          </td>
                          <td>
                            <div className="profile-keywords">
                              {profile.keywords?.length
                                ? profile.keywords.map((word) => (
                                    <Link
                                      key={word}
                                      href={`/live/items?keyword=${encodeURIComponent(word)}`}
                                    >
                                      {word}
                                    </Link>
                                  ))
                                : "—"}
                            </div>
                          </td>
                          <td>{(profile.sources ?? []).map(sourceLabel).join(", ") || "—"}</td>
                          <td>
                            <div className="row-actions">
                              {canViewJobs ? (
                                <ProfileCollect
                                  profileId={String(profile.id ?? profile.name)}
                                  keywords={profile.keywords ?? []}
                                  lang={lang}
                                />
                              ) : null}
                              <ConfirmForm
                                action={deleteProfile.bind(null, profile.id!)}
                                hidden={!canManageSources}
                                title={tr(lang, "ลบโปรไฟล์")}
                                message={tr(
                                  lang,
                                  "การลบโปรไฟล์นี้จะลบคีย์เวิร์ดที่บันทึกไว้ทั้งหมดอย่างถาวรและกู้คืนไม่ได้",
                                )}
                                confirmLabel={tr(lang, "ลบ")}
                              >
                                <button className="mini-btn danger" type="submit">
                                  <T th="ลบ" />
                                </button>
                              </ConfirmForm>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty">
                  <T th="ยังไม่มีโปรไฟล์คำค้น" />
                </div>
              )}

              <form
                action={createProfile}
                className="item-form settings-inline-form"
                hidden={!canManageSources}
              >
                <label>
                  <T th="ชื่อโปรไฟล์" />
                  <input name="name" placeholder={tr(lang, "เช่น ITOPPLUS")} required />
                </label>
                <label>
                  <T th="คีย์เวิร์ดหลัก" />
                  <input name="keywords" placeholder={tr(lang, "คั่นด้วยเครื่องหมายจุลภาค (,)")} />
                </label>
                <label>
                  <T th="แหล่งข่าว" />
                  <input name="sources" placeholder="youtube, gnews, google_trends, wikipedia" />
                </label>
                <SubmitButton pendingTh="กำลังบันทึก…">
                  <T th="บันทึกโปรไฟล์" />
                </SubmitButton>
              </form>
              <p className="src-detail src-note settings-prose">
                {lang === "th"
                  ? "ปุ่มเก็บข้อมูลค้น YouTube, Google News, Google Trends TH และ Wikipedia TH โดยตรงบนเว็บ ใช้ * กับ Google Trends TH และ Wikipedia TH เพื่อดึงอันดับทั้งหมด เปิดแหล่งที่ต้องการในหน้าแหล่งข้อมูล หรือเว้นช่อง Sources ว่างเพื่อใช้ทุกแหล่งที่เปิดไว้"
                  : "Collect searches YouTube, Google News, Google Trends TH, and Wikipedia TH directly on the web. Use * to collect full rankings from Google Trends TH and Wikipedia TH. Enable sources on the Sources page, or leave Sources blank to use all enabled web sources."}
              </p>
            </section>
          ) : null}

          {showsBusiness ? (
            <section
              className="card settings-panel"
              id="business-profile"
              aria-labelledby="settings-business-title"
            >
              <div className="card-head">
                <h2 id="settings-business-title">
                  <T th="ข้อมูลธุรกิจ" />
                </h2>
                <span className="chart-note">
                  {businessProfile ? (
                    businessUpdatedLabel ? (
                      `${tr(lang, "อัปเดตล่าสุด")} ${businessUpdatedLabel}`
                    ) : (
                      <T th="บันทึกแล้ว" />
                    )
                  ) : (
                    <T th="ยังไม่บันทึก" />
                  )}
                </span>
              </div>
              <div className="settings-business-progress">
                <label className="chart-note" htmlFor="settings-business-progress">
                  <T th="กรอกแล้ว" /> {businessFilled}/6
                </label>
                <progress id="settings-business-progress" max={6} value={businessFilled} />
              </div>
              {!businessProfile ? (
                <p className="account-note">
                  <T th="AI จะเก่งขึ้นมากถ้าบอกมันว่าคุณขายอะไร — กรอกข้อมูลธุรกิจไว้ตรงนี้ สักข้อก็พอ" />
                </p>
              ) : null}
              {!canManageItems ? (
                businessProfile ? (
                  <div className="account-grid">
                    <div>
                      <span className="account-label">
                        <T th="ชื่อธุรกิจ" />
                      </span>
                      <div className="account-value">{businessProfile.business_name || "—"}</div>
                    </div>
                    <div>
                      <span className="account-label">
                        <T th="สินค้า/บริการ" />
                      </span>
                      <div className="account-value">{businessProfile.products || "—"}</div>
                    </div>
                    <div>
                      <span className="account-label">
                        <T th="กลุ่มเป้าหมาย" />
                      </span>
                      <div className="account-value">{businessProfile.audience || "—"}</div>
                    </div>
                    <div>
                      <span className="account-label">
                        <T th="ตลาด/พื้นที่ให้บริการ" />
                      </span>
                      <div className="account-value">{businessProfile.market || "—"}</div>
                    </div>
                    <div>
                      <span className="account-label">
                        <T th="เป้าหมาย" />
                      </span>
                      <div className="account-value">{businessProfile.goals || "—"}</div>
                    </div>
                  </div>
                ) : (
                  <p className="account-note">
                    <T th="สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะแก้ไขข้อมูลธุรกิจได้" />
                  </p>
                )
              ) : null}
              <form
                action={saveBusinessProfileAction}
                className="workspace-form settings-business-form"
                hidden={!canManageItems}
                aria-describedby="settings-business-policy"
              >
                <label>
                  <T th="ชื่อธุรกิจ" />
                  <input
                    name="business_name"
                    maxLength={200}
                    placeholder={tr(lang, "เช่น ร้านกาแฟสเปเชียลตี้")}
                    defaultValue={businessProfile?.business_name ?? ""}
                  />
                </label>
                <label>
                  <T th="สินค้า/บริการ" />
                  <textarea
                    name="products"
                    rows={2}
                    maxLength={500}
                    placeholder={tr(lang, "เช่น ร้านกาแฟสเปเชียลตี้ใจกลางเมือง")}
                    defaultValue={businessProfile?.products ?? ""}
                  />
                </label>
                <label>
                  <T th="กลุ่มเป้าหมาย" />
                  <textarea
                    name="audience"
                    rows={2}
                    maxLength={500}
                    placeholder={tr(lang, "เช่น ผู้หญิงวัยทำงาน อายุ 25-35 ปี ที่อาศัยในกรุงเทพฯ")}
                    defaultValue={businessProfile?.audience ?? ""}
                  />
                </label>
                <label>
                  <T th="ตลาด/พื้นที่ให้บริการ" />
                  <input
                    name="market"
                    maxLength={200}
                    placeholder={tr(lang, "เช่น ประเทศไทย หรือ กรุงเทพฯ และปริมณฑล")}
                    defaultValue={businessProfile?.market ?? ""}
                  />
                </label>
                <label>
                  <T th="เป้าหมาย" />
                  <textarea
                    name="goals"
                    rows={2}
                    maxLength={500}
                    placeholder={tr(lang, "เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า")}
                    defaultValue={businessProfile?.goals ?? ""}
                  />
                </label>
                <label>
                  <T th="คู่แข่ง (ไม่บังคับ)" />
                  <textarea
                    name="competitors"
                    rows={2}
                    maxLength={500}
                    placeholder={tr(lang, "เช่น ร้านกาแฟเจ้าดังในย่าน")}
                    defaultValue={businessProfile?.competitors ?? ""}
                  />
                </label>
                <label>
                  <T th="โทนเสียง" />
                  <select name="tone" defaultValue={businessProfile?.tone ?? "casual"}>
                    <option value="formal">{tr(lang, "ทางการ (Formal)")}</option>
                    <option value="casual">{tr(lang, "กันเอง (Casual)")}</option>
                    <option value="sales">{tr(lang, "ชวนซื้อ (Sales)")}</option>
                    <option value="storytelling">{tr(lang, "เล่าเรื่อง (Storytelling)")}</option>
                  </select>
                </label>
                <div className="settings-exclusions">
                  <label>
                    <T th="หัวข้อที่ยกเว้น (ไม่บังคับ)" />
                    <textarea
                      name="excluded_topics"
                      rows={2}
                      maxLength={500}
                      aria-describedby="settings-exclusions-help"
                      defaultValue={(businessProfile?.excluded_topics ?? []).join(", ")}
                    />
                  </label>
                  <small className="chart-note" id="settings-exclusions-help">
                    {tr(
                      lang,
                      "คั่นด้วยเครื่องหมายจุลภาค เช่น casino, gambling, enterprise software — สัญญาณที่ตรงคำเหล่านี้จะไม่ขึ้น Live Brief",
                    )}
                  </small>
                </div>
                <SubmitButton pendingTh="กำลังบันทึก…">
                  <T th="บันทึกข้อมูลธุรกิจ" />
                </SubmitButton>
              </form>
              <p className="src-detail src-note settings-prose" id="settings-business-policy">
                <T th="ข้อมูลนี้ใช้ประกอบการตอบของ AI และจะถูกส่งไปประมวลผลกับผู้ให้บริการ AI ภายนอก (SenseNova / Google Gemini) เมื่อสร้างสรุป คอนเทนต์ แผน หรือ SWOT" />{" "}
                <T th="กรอกสินค้า/บริการ กลุ่มเป้าหมาย หรือเป้าหมายอย่างน้อยหนึ่งข้อ" />
              </p>
            </section>
          ) : null}

          {showsBrain ? (
            <BrainSettings
              lang={lang}
              canManage={caps.manageItems || (writable && !workspaceContext?.enabled)}
              quota={brainQuota}
              competitors={competitors}
              serverBrain={describeServerLlm()}
              addCompetitorAction={addCompetitorAction}
              toggleCompetitorConfirmAction={toggleCompetitorConfirmAction}
              deleteCompetitorAction={deleteCompetitorAction}
              memoryEnabled={memoryEnabled}
              memories={memories}
              canManageMemory={caps.manageMembers}
              setMemoryEnabled={setRailMemoryEnabled}
              clearMemory={clearRailMemoryAction}
            />
          ) : null}

          {showsJobs && canViewJobs ? (
            <section className="card settings-panel" aria-labelledby="settings-jobs-title">
              <div className="card-head">
                <h2 id="settings-jobs-title">
                  <T th="คิวงาน" />
                </h2>
                {jobs.length > 0 && (
                  <span className="chart-note queue-counts">
                    {trTemplate(lang, "{total} งานล่าสุด · รอคิว {queued} · กำลังทำงาน {running}", {
                      total: String(jobs.length),
                      queued: String(jobs.filter((job) => job.status === "queued").length),
                      running: String(jobs.filter((job) => job.status === "running").length),
                    })}
                  </span>
                )}
              </div>
              <div className="settings-queue-pulse">
                {heartbeatUnavailable ? (
                  <p className="chart-note">
                    <T th="ไม่สามารถตรวจสถานะ worker ได้" />
                  </p>
                ) : (
                  <WorkerStatus
                    workers={queueHealth.workers}
                    online={queueHealth.online}
                    progress={queueHealth.progress}
                  />
                )}
                <QueueRefresh checkedAt={jobsCheckedAt} />
              </div>
              {sp.cancel ? (
                <p className="account-note">
                  Cancellation requested for job #{sp.cancel}. The worker stops at its next
                  checkpoint.
                </p>
              ) : null}
              {sp.error === "job" ? <p className="status err">Invalid job id.</p> : null}
              {jobsUnavailable ? (
                <p className="status err">
                  Job history is unavailable right now. Check the jobs migration and Supabase
                  connection.
                </p>
              ) : jobs.length ? (
                <div className="settings-queue-register">
                  <QueueHistory jobs={jobs} lang={lang} />
                  <div className="tbl-scroll">
                    <QueueJobs
                      jobs={jobs}
                      lang={lang}
                      canManage={canViewJobs}
                      workerOnline={heartbeatUnavailable ? null : queueHealth.online}
                      cancelAction={cancelJob}
                      discardAction={discardJob}
                    />
                  </div>
                </div>
              ) : (
                <div className="empty">
                  <T th="ยังไม่มีงาน" />
                </div>
              )}
            </section>
          ) : null}

          {showsData ? (
            <div className="settings-data-grid">
              <section
                className="card settings-panel settings-data-index"
                aria-labelledby="settings-data-title"
              >
                <div className="card-head">
                  <h2 id="settings-data-title">
                    <T th="ข้อมูล" />
                  </h2>
                  <span className="chart-note">
                    <T th="ฐานข้อมูลพื้นที่ทำงาน" />
                  </span>
                </div>
                <ul className="settings-data-register">
                  {[
                    { label: "รายการที่ใช้งานอยู่", value: counts?.items, href: "/live/items" },
                    { label: "คลังเก็บ", value: counts?.archive, href: "/live/archive" },
                    { label: "โฆษณา", value: counts?.ads, href: "/live/ads" },
                    { label: "แหล่งข่าว", value: counts?.sources, href: "/live/sources" },
                  ].map(({ label, value, href }) => (
                    <li key={href}>
                      <Link href={href}>
                        <span>{tr(lang, label)}</span>
                        <b>{value?.toLocaleString(lang) ?? "—"}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              <section
                className="card settings-panel"
                aria-labelledby="settings-transfer-title"
                hidden={!canExportData && !canManageItems}
              >
                <div className="card-head">
                  <h2 id="settings-transfer-title">
                    <T th="ส่งออกและนำเข้าข้อมูล" />
                  </h2>
                  <span className="chart-note">
                    <T th="เฉพาะรายการที่ใช้งานอยู่" />
                  </span>
                </div>
                <div className="row-actions">
                  <a className="btn btn-ghost" href="/api/export">
                    <T th="ส่งออกรายการเป็น JSON" />
                  </a>
                  <a className="btn btn-ghost" href="/api/export/items">
                    <T th="ส่งออกรายการ CSV" />
                  </a>
                </div>
                <ProcessForm
                  action={importItems}
                  className="item-form"
                  hidden={!canManageItems}
                  title="กำลังนำเข้าข้อมูล…"
                  subtitle="กำลังตรวจสอบและบันทึกรายการจากไฟล์ JSON"
                >
                  <label>
                    <T th="ไฟล์รายการ JSON" />
                    <input type="file" name="file" accept="application/json,.json" required />
                  </label>
                  <SubmitButton pendingTh="กำลังนำเข้า…">
                    <T th="นำเข้าไฟล์ JSON" />
                  </SubmitButton>
                </ProcessForm>
              </section>

              <section className="card settings-panel" aria-labelledby="settings-session-title">
                <div className="card-head">
                  <h2 id="settings-session-title">
                    <T th="เซสชันเก็บข้อมูลบนเครื่อง" />
                  </h2>
                  <span className="chart-note">
                    <T th="เฉพาะบนเครื่องเจ้าของระบบ" />
                  </span>
                </div>
                <p className="src-detail src-note settings-prose">
                  <T th="แหล่งข่าวที่ต้องล็อกอิน (TikTok / FB Ads / TikTok Ads) ใช้เซสชันบนเครื่องของเจ้าของระบบและตัวรันเบื้องหลัง ส่วนช่องทางเว็บทั้งหมดทำงานได้ทันทีบนคลาวด์" />
                </p>
                <details className="compact-disclosure">
                  <summary>
                    <T th="คำสั่งสำหรับผู้ดูแลระบบ" />
                  </summary>
                  <p className="src-detail src-note settings-prose">
                    <code>python backend/playwright_login.py</code>
                  </p>
                </details>
              </section>

              <section
                className="card settings-panel settings-data-danger"
                aria-labelledby="settings-cleanup-title"
                hidden={!canManageItems}
              >
                <div className="card-head">
                  <h2 id="settings-cleanup-title">
                    <T th="ล้างรายการเก่า" />
                  </h2>
                  <span className="chart-note">
                    <T th="เฉพาะข่าวและโพสต์ (ไม่ลบโฆษณา)" />
                  </span>
                </div>
                <ConfirmForm
                  action={pruneOld}
                  hidden={!canManageItems}
                  className="item-form"
                  title={tr(lang, "ลบรายการเก่า")}
                  message={tr(
                    lang,
                    "ลบรายการ youtube / gnews / tiktok ที่เก่ากว่าจำนวนวันที่ระบุอย่างถาวร โฆษณาจะไม่ถูกลบ และกู้คืนไม่ได้",
                  )}
                  confirmLabel={tr(lang, "ลบถาวร")}
                >
                  <label>
                    <T th="เก่ากว่า (วัน)" />
                    <input
                      name="days"
                      type="number"
                      min="1"
                      step="1"
                      placeholder={tr(lang, "เช่น 30")}
                      required
                    />
                  </label>
                  <button className="btn btn-danger" type="submit">
                    <T th="ลบข้อมูลเก่า" />
                  </button>
                </ConfirmForm>
                <p className="src-detail src-note settings-prose">
                  <T th="ลบถาวรเฉพาะ youtube / gnews / tiktok ที่เก่ากว่า N วัน; ads ไม่ถูกลบ" />
                </p>
              </section>

              <section
                className="card settings-panel"
                aria-labelledby="settings-data-sources-title"
              >
                <div className="card-head">
                  <h2 id="settings-data-sources-title">
                    <T th="แหล่งข่าว" />
                  </h2>
                  <span className="chart-note">
                    <T th="สรุปตามแหล่งที่เก็บมา" />
                  </span>
                </div>
                <ul className="settings-data-register">
                  {Object.entries(metadata?.bySource ?? {}).map(([source, count]) => (
                    <li key={source}>
                      <Link href={`/live/items?source=${encodeURIComponent(source)}`}>
                        {sourceLabel(source)}
                        <b>{count.toLocaleString(lang)}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          ) : null}
          {showsDevices && (deviceAgentEnabled || devices.length > 0) ? (
            <AgentDevices devices={devices} lang={lang} enabled={deviceAgentEnabled} />
          ) : null}
        </div>
    </section>
  );
}
