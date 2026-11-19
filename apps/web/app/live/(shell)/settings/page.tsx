import { T } from "@/components/i18n/language-provider";
import { ConfirmForm } from "@/components/live/confirm-form";
import { WorkspaceAdmin } from "@/components/live/workspace-admin";
import { SubmitButton } from "@/components/submit-button";
import { getBusinessProfile, PROFILE_KIND } from "@/lib/ai/store";
import { isOwner } from "@/lib/auth/owner";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { getCounts } from "@/lib/data/counts";
import { getQueueHealth, listRecentJobs, type RecentJob } from "@/lib/data/jobs";
import { getSampleMetadata, listProfiles, sourceLabel } from "@/lib/data/live";
import { canCancel, canDiscard } from "@/lib/job-feedback";
import { resolveSettingsSection } from "@/lib/settings-section";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant, isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";
import type { WorkspaceMembership } from "@/lib/workspaces/selection";

import {
  cancelJob,
  collectProfile,
  createProfile,
  deleteProfile,
  discardJob,
  importItems,
  pruneOld,
  saveBusinessProfileAction,
  updateOwnPassword,
} from "./actions";

export const dynamic = "force-dynamic";

const SAMPLE_WORKSPACE: WorkspaceMembership = {
  workspaceId: "sample",
  name: "Sample workspace",
  slug: "sample",
  ownerId: "sample",
  isOwner: true,
  roleName: null,
  permissions: [],
  role: null,
};

/**
 * updated_at of the stored profile row (the payload itself holds no timestamp).
 * Local to Settings — getBusinessProfile keeps its signature. Null in mockup
 * or when nothing is saved. Never throws.
 */
async function getBusinessProfileUpdatedAt(): Promise<string | null> {
  if (appVariant() === "mockup") return null;
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return null;
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("updated_at")
      .eq("workspace_id", workspaceId)
      .eq("kind", PROFILE_KIND)
      .eq("scope_key", "default")
      .maybeSingle();
    if (error || !data) return null;
    const updatedAt = (data as { updated_at?: unknown }).updated_at;
    return typeof updatedAt === "string" ? updatedAt : null;
  } catch {
    return null;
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
    passwordSet?: string;
    passwordError?: string;
  }>;
}) {
  const sp = await searchParams;
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const section = resolveSettingsSection(sp.section, {
    passwordSet: sp.passwordSet,
    passwordError: sp.passwordError,
    workspaceInvite: sp.workspaceInvite,
    accountInvite: sp.accountInvite,
    workspaceError: sp.workspaceError,
    workspaceArchived: sp.workspaceArchived,
    workspaceRestored: sp.workspaceRestored,
    workspaceRenamed: sp.workspaceRenamed,
    shareLink: sp.shareLink,
    collect: sp.collect,
    cancel: sp.cancel,
    error: sp.error,
  });
  const isFallback = section === null;
  const showsAccount = isFallback || section === "account";
  const showsWorkspace = isFallback || section === "workspace" || section === "share";
  const showsProfiles = isFallback || section === "profiles";
  const showsJobs = isFallback || section === "jobs";
  const showsData = isFallback || section === "data";
  const showsBusiness = isFallback || section === "business";

  // Shared per-request verified user (same read as the shell and workspace context),
  // started alongside the section reads instead of after them. Profiles + Data read the
  // shared profiles reader and the narrow sample metadata instead of a full summary.
  const needsProfiles = isFallback || section === "profiles";
  const needsSources = isFallback || section === "data";
  const [profiles, metadata, counts, verified, businessProfile, businessUpdatedAt] =
    await Promise.all([
      needsProfiles
        ? listProfiles().catch(() => [])
        : Promise.resolve([] as Awaited<ReturnType<typeof listProfiles>>),
      needsSources
        ? getSampleMetadata()
        : Promise.resolve(null as Awaited<ReturnType<typeof getSampleMetadata>> | null),
      isFallback || section === "data" ? getCounts() : Promise.resolve(null),
      getVerifiedUser(),
      showsBusiness
        ? getBusinessProfile().catch((): null => null)
        : Promise.resolve(null as Awaited<ReturnType<typeof getBusinessProfile>>),
      showsBusiness ? getBusinessProfileUpdatedAt().catch((): null => null) : Promise.resolve(null),
    ]);
  const workspaceContext =
    showsWorkspace ||
    section === "data" ||
    section === "profiles" ||
    section === "jobs" ||
    section === "business"
      ? await getWorkspaceContext()
      : null;
  const caps = workspaceCapabilities(workspaceContext?.workspace ?? null);
  const displayedWorkspace = preview ? SAMPLE_WORKSPACE : workspaceContext?.workspace;

  let jobs: RecentJob[] = [];
  let jobsUnavailable = false;
  let queueHealth: Awaited<ReturnType<typeof getQueueHealth>> = {
    workers: [],
    online: false,
    lastSeen: null,
    progress: { lastJobId: null, lastJobKind: null, lastJobAt: null, lastJobStatus: null },
  };
  if (isFallback || section === "jobs") {
    try {
      jobs = await listRecentJobs(5);
    } catch {
      // The jobs migration may not be applied yet; keep the rest of Settings usable.
      jobsUnavailable = true;
    }
    try {
      queueHealth = await getQueueHealth();
    } catch {
      // Keep the offline default: a failed heartbeat read still explains a stale queue.
    }
  }

  const seenLabel = (value: string | null): string | null => {
    if (!value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  };
  const lastSeenLabel = seenLabel(queueHealth.lastSeen);
  const progressLabel = seenLabel(queueHealth.progress.lastJobAt);

  const accountName: string = verified.name || "—";
  const accountEmail = verified.email || "—";
  const accountId = verified.id;

  const workspaceRole = workspaceContext?.workspace
    ? workspaceContext.workspace.isOwner
      ? "Workspace owner"
      : (workspaceContext.workspace.roleName ?? "Member")
    : null;
  const ownerLabel = isOwner(accountId)
    ? "Owner"
    : (workspaceRole ?? (accountEmail !== "—" ? "Invited member" : "—"));

  const businessUpdatedLabel = ((): string | null => {
    if (!businessUpdatedAt) return null;
    const parsed = new Date(businessUpdatedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
  })();

  return (
    <section className="page active" id="page-settings">
      <link rel="stylesheet" href="/assets/css/layout-settings.css" />
      <h2 className="visually-hidden">Settings</h2>
      {showsAccount ? (
        <>
          <div className="card account-card" id="account">
            <div className="card-head">
              <h3>Account</h3>
              <span className="chart-note">Read-only</span>
            </div>
            <div className="account-grid">
              <div>
                <span className="account-label">Name</span>
                <div className="account-value">{accountName}</div>
              </div>
              <div>
                <span className="account-label">Email</span>
                <div className="account-value">{accountEmail}</div>
              </div>
              <div>
                <span className="account-label">Access</span>
                <div className="account-value">{ownerLabel}</div>
              </div>
            </div>
            <p className="account-note">
              {ownerLabel === "Owner"
                ? "You own this workspace and its data."
                : "Invited members share this workspace and its data."}
            </p>
          </div>

          <div className="card" id="password">
            <div className="card-head">
              <h3>Sign-in password</h3>
              <span className="chart-note">magic-link login is disabled</span>
            </div>
            {sp.passwordSet ? <p className="chart-note">Password updated.</p> : null}
            {sp.passwordError ? (
              <p className="chart-note">
                {sp.passwordError === "confirm"
                  ? "Passwords do not match."
                  : sp.passwordError === "length"
                    ? "Use at least 8 characters."
                    : "Could not update the password. Try again."}
              </p>
            ) : null}
            {!writable ? (
              <p className="account-note">Password changes are unavailable in the mockup.</p>
            ) : null}
            <form action={updateOwnPassword} className="workspace-form">
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <label>
                Confirm password
                <input
                  name="confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <SubmitButton pendingTh="กำลังบันทึก…" disabled={!writable}>
                Save password
              </SubmitButton>
            </form>
          </div>
        </>
      ) : null}

      {section === "share" && !caps.manageShares && !preview ? (
        <div className="card">
          <div className="empty">
            You do not have permission to manage share links in this workspace.
          </div>
        </div>
      ) : null}

      {showsWorkspace && displayedWorkspace && (preview || workspaceContext?.enabled) ? (
        <WorkspaceAdmin
          focus={section === "share" ? "share" : section === "workspace" ? "workspace" : undefined}
          workspace={displayedWorkspace}
          memberships={preview ? [SAMPLE_WORKSPACE] : (workspaceContext?.memberships ?? [])}
          accountId={workspaceContext?.accountId ?? null}
          platformOwner={preview || isOwner(accountId)}
          generatedWorkspaceInvite={sp.workspaceInvite}
          generatedAccountInvite={sp.accountInvite}
          shareLink={sp.shareLink}
          workspaceError={sp.workspaceError}
          workspaceArchived={sp.workspaceArchived}
          workspaceRestored={sp.workspaceRestored}
          workspaceRenamed={sp.workspaceRenamed}
        />
      ) : null}

      {showsProfiles ? (
        <div className="card">
          <div className="card-head">
            <h3>Profiles</h3>
            <span className="chart-note">{profiles.length} saved</span>
          </div>
          {sp.collect ? (
            <p className="account-note">{sp.collect} collect job(s) queued for the local worker.</p>
          ) : null}
          {profiles.length ? (
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Profile</th>
                    <th scope="col">Keywords</th>
                    <th scope="col">Sources</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((profile) => (
                    <tr key={profile.id ?? profile.name}>
                      <td>{profile.name}</td>
                      <td>{(profile.keywords ?? []).join(", ") || "—"}</td>
                      <td>{(profile.sources ?? []).map(sourceLabel).join(", ") || "—"}</td>
                      <td>
                        <div className="row-actions">
                          <form
                            action={preview ? undefined : collectProfile.bind(null, profile.id!)}
                            hidden={!caps.collect && !preview}
                          >
                            <button
                              className="mini-btn"
                              type="submit"
                              disabled={preview || !(profile.keywords ?? []).length}
                            >
                              Collect
                            </button>
                          </form>
                          {preview ? (
                            <button className="mini-btn danger" type="button" disabled>
                              Delete
                            </button>
                          ) : (
                            <ConfirmForm
                              action={deleteProfile.bind(null, profile.id!)}
                              hidden={!caps.manageSources}
                              title="Delete profile"
                              message="This permanently removes the saved profile and its keywords. It cannot be undone."
                              confirmLabel="Delete"
                            >
                              <button className="mini-btn danger" type="submit">
                                Delete
                              </button>
                            </ConfirmForm>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No profiles yet.</div>
          )}

          <form
            action={preview ? undefined : createProfile}
            className="item-form"
            hidden={!caps.manageSources && !preview}
          >
            <label>
              Profile name
              <input name="name" placeholder="e.g. ITOPPLUS" required disabled={preview} />
            </label>
            <label>
              Keywords
              <input name="keywords" placeholder="comma separated" disabled={preview} />
            </label>
            <label>
              Sources
              <input name="sources" placeholder="youtube, gnews, tiktok" disabled={preview} />
            </label>
            <button className="btn btn-primary" type="submit" disabled={preview}>
              Save profile
            </button>
          </form>
          <p className="src-detail src-note">
            Sources limit what this profile searches; enabled collectors come from{" "}
            <code>COLLECT_CONNECTORS</code>.
          </p>
        </div>
      ) : null}

      {showsBusiness ? (
        <div className="card" id="business-profile">
          <div className="card-head">
            <h3>Business profile</h3>
            <span className="chart-note">
              {preview
                ? "ข้อมูลตัวอย่าง"
                : businessProfile
                  ? businessUpdatedLabel
                    ? `อัปเดตล่าสุด ${businessUpdatedLabel}`
                    : "บันทึกแล้ว"
                  : "ยังไม่บันทึก"}
            </span>
          </div>
          {!businessProfile ? (
            <p className="account-note">
              AI จะเก่งขึ้นมากถ้าบอกมันว่าคุณขายอะไร — กรอกข้อมูลธุรกิจไว้ตรงนี้ สักข้อก็พอ
            </p>
          ) : null}
          {!caps.manageItems && !preview ? (
            businessProfile ? (
              <div className="account-grid">
                <div>
                  <span className="account-label">ชื่อธุรกิจ</span>
                  <div className="account-value">{businessProfile.business_name || "—"}</div>
                </div>
                <div>
                  <span className="account-label">สินค้า/บริการ</span>
                  <div className="account-value">{businessProfile.products || "—"}</div>
                </div>
                <div>
                  <span className="account-label">กลุ่มเป้าหมาย</span>
                  <div className="account-value">{businessProfile.audience || "—"}</div>
                </div>
                <div>
                  <span className="account-label">เป้าหมาย</span>
                  <div className="account-value">{businessProfile.goals || "—"}</div>
                </div>
              </div>
            ) : (
              <p className="account-note">สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะแก้ไขข้อมูลธุรกิจได้</p>
            )
          ) : null}
          <form
            action={preview ? undefined : saveBusinessProfileAction}
            className="workspace-form"
            hidden={!caps.manageItems && !preview}
          >
            <label>
              ชื่อธุรกิจ
              <input
                name="business_name"
                maxLength={200}
                placeholder="เช่น ร้านกาแฟสเปเชียลตี้"
                defaultValue={businessProfile?.business_name ?? ""}
                disabled={preview}
              />
            </label>
            <label>
              สินค้า/บริการ
              <textarea
                name="products"
                rows={2}
                maxLength={500}
                placeholder="เช่น กาแฟสเปเชียลตี้ใจกลางเมือง"
                defaultValue={businessProfile?.products ?? ""}
                disabled={preview}
              />
            </label>
            <label>
              กลุ่มเป้าหมาย
              <textarea
                name="audience"
                rows={2}
                maxLength={500}
                placeholder="เช่น คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า"
                defaultValue={businessProfile?.audience ?? ""}
                disabled={preview}
              />
            </label>
            <label>
              เป้าหมาย
              <textarea
                name="goals"
                rows={2}
                maxLength={500}
                placeholder="เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า"
                defaultValue={businessProfile?.goals ?? ""}
                disabled={preview}
              />
            </label>
            <label>
              คู่แข่ง (ไม่บังคับ)
              <textarea
                name="competitors"
                rows={2}
                maxLength={500}
                placeholder="เช่น ร้านกาแฟเจ้าดังในย่าน"
                defaultValue={businessProfile?.competitors ?? ""}
                disabled={preview}
              />
            </label>
            <label>
              โทนเสียง
              <select
                name="tone"
                defaultValue={businessProfile?.tone ?? "casual"}
                disabled={preview}
              >
                <option value="formal">ทางการ (formal)</option>
                <option value="casual">กันเอง (casual)</option>
                <option value="sales">ชวนซื้อ (sales)</option>
                <option value="storytelling">เล่าเรื่อง (storytelling)</option>
              </select>
            </label>
            <button className="btn btn-primary" type="submit" disabled={preview}>
              บันทึกข้อมูลธุรกิจ
            </button>
          </form>
          <p className="src-detail src-note">
            ข้อมูลนี้ใช้ประกอบการตอบของ AI เท่านั้น ไม่ถูกส่งออกไปไหน กรอกสินค้า/บริการ กลุ่มเป้าหมาย
            หรือเป้าหมายอย่างน้อยหนึ่งข้อ
          </p>
        </div>
      ) : null}

      {showsJobs ? (
        <div className="card">
          <div className="card-head">
            <h3>
              <T th="งานล่าสุด" />
            </h3>
            <span className="chart-note">Latest 5</span>
          </div>
          <p className="account-note">
            <T th="สถานะ worker" />
            {queueHealth.workers.length === 0 ? (
              <>
                {" — "}
                <T th="ไม่มี worker" />
              </>
            ) : (
              queueHealth.workers.map((worker) => (
                <span key={worker.id} style={{ marginLeft: 10 }}>
                  {worker.name}: <T th={worker.online ? "ออนไลน์" : "ออฟไลน์"} />
                  {seenLabel(worker.lastSeen) ? (
                    <>
                      {" · "}
                      <T th="เช็กครั้งล่าสุด" /> {seenLabel(worker.lastSeen)}
                    </>
                  ) : null}
                </span>
              ))
            )}
          </p>
          <p className="account-note">
            <T th="งานล่าสุดที่ worker รับไป" />
            {queueHealth.progress.lastJobId === null ? (
              <>
                {" — "}
                <T th="ยังไม่มีงานที่ worker รับไป" />
              </>
            ) : (
              <>
                {" #"}
                {queueHealth.progress.lastJobId} · {queueHealth.progress.lastJobStatus}
                {progressLabel ? ` · ${progressLabel}` : ""}
              </>
            )}
          </p>
          {!queueHealth.online ? (
            <p className="account-note">
              <T th="ไม่มี worker" />
              {lastSeenLabel ? (
                <>
                  {" · "}
                  <T th="เช็กครั้งล่าสุด" /> {lastSeenLabel}
                </>
              ) : null}
              {" — "}
              <T th="งานนี้รันไม่ได้เพราะไม่มี worker" />
            </p>
          ) : null}
          {sp.cancel ? (
            <p className="account-note">
              Cancellation requested for job #{sp.cancel}. The worker stops at its next checkpoint.
            </p>
          ) : null}
          {sp.error === "job" ? <p className="status err">Invalid job id.</p> : null}
          {jobsUnavailable ? (
            <p className="status err">
              Job history is unavailable right now. Check the jobs migration and Supabase
              connection.
            </p>
          ) : jobs.length ? (
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col">
                      <T th="ประเภทงาน" />
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Progress</th>
                    <th scope="col">Error</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => {
                    const cancellable = canCancel(job);
                    const discardable = canDiscard(job, queueHealth.online);
                    return (
                      <tr key={job.id}>
                        <td>#{job.id}</td>
                        <td>
                          <T
                            th={
                              job.kind === "fetch"
                                ? "เริ่มค้นหาด้วยตนเอง"
                                : job.kind === "refresh_views"
                                  ? "รีเฟรชยอดวิว"
                                  : "งานเก็บข้อมูล"
                            }
                          />
                        </td>
                        <td>{job.status}</td>
                        <td>{job.total > 0 ? `${job.progress}/${job.total}` : "—"}</td>
                        <td className="job-error" title={job.error ?? undefined}>
                          {job.error ?? "—"}
                        </td>
                        <td>
                          <div className="row-actions">
                            {cancellable ? (
                              <form
                                action={preview ? undefined : cancelJob}
                                hidden={!caps.collect && !preview}
                              >
                                <input type="hidden" name="id" value={job.id} />
                                <button
                                  className="mini-btn danger"
                                  type="submit"
                                  disabled={preview}
                                >
                                  Cancel
                                </button>
                              </form>
                            ) : null}
                            {discardable ? (
                              <form
                                action={preview ? undefined : discardJob}
                                hidden={!caps.collect && !preview}
                              >
                                <input type="hidden" name="id" value={job.id} />
                                <button
                                  className="mini-btn danger"
                                  type="submit"
                                  disabled={preview}
                                >
                                  <T th="ทิ้งงาน" />
                                </button>
                              </form>
                            ) : null}
                            {!cancellable && !discardable ? "—" : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              <T th="ยังไม่มีงาน" />
            </div>
          )}
        </div>
      ) : null}

      {showsData ? (
        <>
          <div className="card">
            <div className="card-head">
              <h3>Data</h3>
              <span className="chart-note">
                {preview ? "Sample data" : "Supabase (service role, server-side)"}
              </span>
            </div>
            <div className="metric-grid">
              <div className="m">
                <b>{(counts?.items ?? 0).toLocaleString("en-US")}</b>
                <span>Active items</span>
              </div>
              <div className="m">
                <b>{(counts?.archive ?? 0).toLocaleString("en-US")}</b>
                <span>Archived</span>
              </div>
              <div className="m">
                <b>{(counts?.ads ?? 0).toLocaleString("en-US")}</b>
                <span>Ads</span>
              </div>
              <div className="m">
                <b>{counts?.sources ?? 0}</b>
                <span>Sources</span>
              </div>
            </div>
          </div>

          <div className="card" hidden={!caps.exportData && !caps.manageItems && !preview}>
            <div className="card-head">
              <h3>Export &amp; import</h3>
              <span className="chart-note">Active items only</span>
            </div>
            <div className="row-actions" style={{ marginBottom: 12 }}>
              {preview ? (
                <>
                  <button className="btn btn-ghost" type="button" disabled>
                    Export active items (JSON)
                  </button>
                  <button className="btn btn-ghost" type="button" disabled>
                    Export items CSV
                  </button>
                </>
              ) : (
                <>
                  <a className="btn btn-ghost" href="/api/export">
                    Export active items (JSON)
                  </a>
                  <a className="btn btn-ghost" href="/api/export/items">
                    Export items CSV
                  </a>
                </>
              )}
            </div>
            <form
              action={preview ? undefined : importItems}
              className="item-form"
              hidden={!caps.manageItems && !preview}
            >
              <label>
                Items JSON file
                <input
                  type="file"
                  name="file"
                  accept="application/json,.json"
                  required
                  disabled={preview}
                />
              </label>
              <button className="btn btn-primary" type="submit" disabled={preview}>
                Import items JSON
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Collector sessions</h3>
              <span className="chart-note">Local only</span>
            </div>
            <p className="src-detail src-note">
              TikTok / FB Ads / TikTok Ads need a login session on the owner&rsquo;s machine:{" "}
              <code>python backend/playwright_login.py</code>, then run the worker. Production
              cannot show session status (there is no service key in the browser). The Collect
              action queues only the connectors enabled in <code>COLLECT_CONNECTORS</code>; a
              profile&rsquo;s keywords choose the search terms, not the connector list.
            </p>
          </div>

          <div className="card" hidden={!caps.manageItems && !preview}>
            <div className="card-head">
              <h3>Prune old items</h3>
              <span className="chart-note">Organic sources only</span>
            </div>
            {preview ? (
              <form className="item-form">
                <label>
                  Older than (days)
                  <input
                    name="days"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 30"
                    disabled
                  />
                </label>
                <button className="btn btn-ghost" type="button" disabled>
                  Prune
                </button>
              </form>
            ) : (
              <ConfirmForm
                action={pruneOld}
                hidden={!caps.manageItems}
                className="item-form"
                title="Prune old items"
                message="Permanently deletes every youtube / gnews / tiktok item older than the number of days below. Ads are never deleted. This cannot be undone."
                confirmLabel="Prune"
              >
                <label>
                  Older than (days)
                  <input
                    name="days"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 30"
                    required
                  />
                </label>
                <button className="btn btn-ghost" type="submit">
                  Prune
                </button>
              </ConfirmForm>
            )}
            <p className="src-detail src-note">
              Prune deletes only youtube / gnews / tiktok items older than N days; ads are never
              deleted.
            </p>
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Sources</h3>
              <span className="chart-note">Collectors</span>
            </div>
            <div className="terms">
              {Object.entries(metadata?.bySource ?? {}).map(([source, count]) => (
                <span className="term" key={source}>
                  {sourceLabel(source)}
                  <b>{count}</b>
                </span>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
