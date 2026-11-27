import Link from "next/link";
import {
  archiveOwnedWorkspace,
  changeWorkspaceMemberRole,
  createOwnedWorkspace,
  createShareLink,
  createWorkspaceRole,
  deleteWorkspace,
  deleteWorkspaceRole,
  inviteAccount,
  inviteWorkspaceMember,
  leaveWorkspace,
  removeWorkspaceMember,
  renameWorkspace,
  restoreOwnedWorkspace,
  revokeAccountInviteAction,
  revokeShareLink,
  revokeWorkspaceInvite,
} from "@/app/live/(shell)/workspace-admin-actions";
import { T } from "@/components/i18n/language-provider";
import { ConfirmForm } from "@/components/live/confirm-form";
import { SubmitButton } from "@/components/submit-button";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { appVariant } from "@/lib/variant";
import { listAccountInvites } from "@/lib/workspaces/invites";
import { workspaceSlotState } from "@/lib/workspaces/limits";
import {
  listAccountWorkspaces,
  listPendingWorkspaceInvites,
  listWorkspaceMembers,
  listWorkspaceRoles,
} from "@/lib/workspaces/members";
import {
  OWNER_ONLY_PERMISSIONS,
  WORKSPACE_PERMISSIONS,
  type WorkspacePermission,
} from "@/lib/workspaces/permissions";
import type { WorkspaceMembership } from "@/lib/workspaces/selection";
import { SHARE_EXPIRY_DAYS } from "@/lib/workspaces/share";
import { listWorkspaceShares } from "@/lib/workspaces/shares";
import { shareKeywordLabel } from "@/lib/workspaces/shares-core";

const DELEGABLE = WORKSPACE_PERMISSIONS.filter(
  (permission) => !(OWNER_ONLY_PERMISSIONS as readonly WorkspacePermission[]).includes(permission),
);

const WORKSPACE_ERRORS: Record<string, string> = {
  "limit-owned": "ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อน",
  "limit-shared": "คุณเป็นสมาชิก workspace ของคนอื่นครบ 2/2 แล้ว",
  name: "กรุณากรอกชื่อ workspace",
  "last-workspace": "นี่คือ workspace สุดท้ายของคุณ — สร้างหรือเข้าร่วม workspace อื่นก่อนจึงจะเก็บถาวรได้",
  auth: "ไม่พบ account ที่ login อยู่",
  workspace: "ทำรายการ workspace ไม่สำเร็จ กรุณาลองใหม่",
};

export async function WorkspaceAdmin({
  workspace,
  memberships,
  accountId,
  platformOwner,
  generatedWorkspaceInvite,
  generatedAccountInvite,
  shareLink,
  workspaceError,
  workspaceArchived,
  workspaceRestored,
  workspaceRenamed,
  workspaceDeleted,
  focus,
}: {
  workspace: WorkspaceMembership;
  memberships: WorkspaceMembership[];
  accountId: string | null;
  platformOwner: boolean;
  generatedWorkspaceInvite?: string;
  generatedAccountInvite?: string;
  shareLink?: string;
  workspaceError?: string;
  workspaceArchived?: string;
  workspaceRestored?: string;
  workspaceRenamed?: string;
  workspaceDeleted?: string;
  /** Filled by the focused Settings sections; omitted for the legacy full-page fallback. */
  focus?: "workspace" | "share";
}) {
  const showWorkspace = focus !== "share";
  const preview = appVariant() === "mockup";
  const showShare = focus !== "workspace";
  const canManageShares = workspace.isOwner || workspace.permissions.includes("sharing.manage");
  const lang = await getLang();
  const dayOptions = SHARE_EXPIRY_DAYS.map((days) => (
    <option key={days} value={days}>
      {trTemplate(lang, "{count} วัน", { count: String(days) })}
    </option>
  ));
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trendrail.vercel.app").replace(
    /\/$/,
    "",
  );
  const [roles, members, invites, owned, shares, accountInvites] = preview
    ? [[], [], [], [], [], []]
    : await Promise.all([
        showWorkspace
          ? listWorkspaceRoles(workspace.workspaceId)
          : Promise.resolve([] as Awaited<ReturnType<typeof listWorkspaceRoles>>),
        showWorkspace
          ? listWorkspaceMembers(workspace.workspaceId)
          : Promise.resolve([] as Awaited<ReturnType<typeof listWorkspaceMembers>>),
        showWorkspace
          ? listPendingWorkspaceInvites(workspace.workspaceId)
          : Promise.resolve([] as Awaited<ReturnType<typeof listPendingWorkspaceInvites>>),
        showWorkspace && accountId
          ? listAccountWorkspaces(accountId)
          : Promise.resolve([] as Awaited<ReturnType<typeof listAccountWorkspaces>>),
        showShare && canManageShares
          ? listWorkspaceShares(workspace.workspaceId)
          : Promise.resolve([]),
        showWorkspace && platformOwner
          ? listAccountInvites()
          : Promise.resolve([] as Awaited<ReturnType<typeof listAccountInvites>>),
      ]);
  const canManageMembers = workspace.isOwner || workspace.permissions.includes("members.manage");
  const slots = workspaceSlotState({
    owned: memberships.filter((membership) => membership.isOwner).length,
    shared: memberships.filter((membership) => !membership.isOwner).length,
  });
  const archived = owned.filter((entry) => entry.archivedAt);
  // Lazy quota deps: this module is also loaded by auth tests with minimal
  // mocks, so these stay out of the static graph (Next caches them after the
  // first load). A failed import degrades to the unlimited cap instead of
  // breaking the Settings render; mockup resolves to the fixed fixture.
  let quotaBytes: number | null = null;
  let quotaMB = "";
  let saveQuotaAction: ((form: FormData) => Promise<void>) | undefined;
  try {
    const [store, helpers, actions] = await Promise.all([
      import("@/lib/ai/store"),
      import("@/app/live/(shell)/settings/business-profile"),
      import("@/app/live/(shell)/settings/actions"),
    ]);
    quotaBytes = await store.getQuotaBytes().catch((): null => null);
    quotaMB = helpers.quotaBytesToMB(quotaBytes);
    saveQuotaAction = actions.saveQuotaAction;
  } catch {
    quotaBytes = null;
    quotaMB = "";
    saveQuotaAction = undefined;
  }
  const quotaLabel = quotaBytes == null ? "ไม่จำกัด" : `${quotaMB} MB`;

  const content = (
    <>
      {showWorkspace ? (
        <>
          <div className="card" id="workspace-manager">
            <div className="card-head">
              <h3>Workspaces</h3>
              <span className="chart-note">{slots.summary}</span>
            </div>
            {workspaceError ? (
              <p className="chart-note" role="alert" aria-live="assertive">
                {tr(lang, WORKSPACE_ERRORS[workspaceError] ?? WORKSPACE_ERRORS.workspace)}
              </p>
            ) : null}
            {workspaceArchived ? (
              <p className="chart-note" role="status">
                <T th="เก็บ workspace เข้าคลังแล้ว" />
              </p>
            ) : null}
            {workspaceRestored ? (
              <p className="chart-note" role="status">
                <T th="กู้ workspace กลับมาแล้ว" />
              </p>
            ) : null}
            {workspaceRenamed ? (
              <p className="chart-note" role="status">
                <T th="เปลี่ยนชื่อ workspace แล้ว" />
              </p>
            ) : null}
            {workspaceDeleted ? (
              <p className="chart-note">
                <T th="ลบ workspace แล้ว" />
              </p>
            ) : null}

            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Workspace</th>
                    <th scope="col">{tr(lang, "บทบาท")}</th>
                    <th scope="col">{tr(lang, "สถานะ")}</th>
                  </tr>
                </thead>
                <tbody>
                  {memberships.map((membership) => (
                    <tr key={membership.workspaceId}>
                      <td>{membership.name}</td>
                      <td>{membership.isOwner ? "owner" : (membership.roleName ?? "member")}</td>
                      <td>
                        <div className="row-actions">
                          {membership.workspaceId === workspace.workspaceId ? (
                            <span>{tr(lang, "กำลังใช้งาน")}</span>
                          ) : null}
                          {membership.isOwner ? (
                            <>
                              <ConfirmForm
                                action={archiveOwnedWorkspace}
                                className="cluster cluster-sm"
                                title={tr(lang, "เก็บถาวร workspace")}
                                message={tr(
                                  lang,
                                  "workspace นี้จะถูกซ่อนจากการใช้งานและคืนโควตาเจ้าของ คุณสามารถกู้คืนภายหลังได้",
                                )}
                                confirmLabel={tr(lang, "เก็บถาวร")}
                              >
                                <input type="hidden" name="id" value={membership.workspaceId} />
                                <button className="mini-btn danger" type="submit">
                                  {tr(lang, "เก็บถาวร")}
                                </button>
                              </ConfirmForm>
                              <ConfirmForm
                                action={deleteWorkspace}
                                className="cluster cluster-sm"
                                title={tr(lang, "ลบ workspace ถาวร")}
                                message={tr(
                                  lang,
                                  "การลบ workspace นี้จะลบรายการ สมาชิก คำเชิญ และลิงก์แชร์ทั้งหมดอย่างถาวรและกู้คืนไม่ได้",
                                )}
                                confirmLabel={tr(lang, "ลบตลอดไป")}
                              >
                                <input type="hidden" name="id" value={membership.workspaceId} />
                                <button className="mini-btn danger" type="submit">
                                  {tr(lang, "ลบตลอดไป")}
                                </button>
                              </ConfirmForm>
                            </>
                          ) : (
                            <ConfirmForm
                              action={leaveWorkspace}
                              className="cluster cluster-sm"
                              title={tr(lang, "ออกจาก workspace")}
                              message={tr(
                                lang,
                                "คุณจะหมดสิทธิ์เข้าถึง workspace นี้ และต้องได้รับคำเชิญใหม่หากต้องการเข้าร่วมอีกครั้ง",
                              )}
                              confirmLabel={tr(lang, "ออก")}
                            >
                              <input type="hidden" name="id" value={membership.workspaceId} />
                              <button className="mini-btn danger" type="submit">
                                {tr(lang, "ออก")}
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

            {archived.length ? (
              <div className="workspace-sub">
                <b>{tr(lang, "Workspace ที่เก็บถาวร")}</b>
                <ul className="latest-list">
                  {archived.map((entry) => (
                    <li key={entry.id}>
                      <span>{entry.name}</span>
                      <form action={restoreOwnedWorkspace}>
                        <input type="hidden" name="id" value={entry.id} />
                        <SubmitButton className="mini-btn" pendingTh="กำลังดำเนินการ…">
                          {tr(lang, "กู้คืน")}
                        </SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {slots.canCreateOwned ? (
              <form action={createOwnedWorkspace} className="workspace-form">
                <b>
                  <T th="สร้าง workspace ใหม่" /> ({slots.owned}/{slots.owned + slots.ownedRemaining})
                </b>
                <label>
                  <T th="ชื่อ workspace" />
                  <input
                    name="name"
                    required
                    maxLength={80}
                    placeholder={tr(lang, "เช่น ITOPPLUS")}
                  />
                </label>
                <SubmitButton pendingTh="กำลังสร้าง…">
                  <T th="สร้าง workspace" />
                </SubmitButton>
              </form>
            ) : (
              <p className="chart-note">
                <T th="ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อนจึงจะสร้างใหม่ได้" />
              </p>
            )}

            {workspace.isOwner ? (
              <form action={renameWorkspace} className="workspace-form">
                <b>
                  <T th="เปลี่ยนชื่อ workspace" />
                </b>
                <input type="hidden" name="id" value={workspace.workspaceId} />
                <label>
                  <T th="ชื่อ workspace ใหม่" />
                  <input
                    name="name"
                    required
                    maxLength={80}
                    defaultValue={workspace.name}
                    placeholder={tr(lang, "ชื่อ workspace ใหม่")}
                  />
                </label>
                <SubmitButton pendingTh="กำลังบันทึก…">
                  <T th="บันทึกชื่อใหม่" />
                </SubmitButton>
              </form>
            ) : null}
          </div>

          <div className="card" id="workspace-quota">
            <div className="card-head">
              <h3>AI storage quota</h3>
              <span className="chart-note">{quotaLabel}</span>
            </div>
            {workspace.isOwner ? (
              <form action={saveQuotaAction} className="workspace-form">
                <label>
                  <T th="เพดาน (MB — เว้นว่าง = ไม่จำกัด)" />
                  <input
                    name="quota_mb"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="เช่น 100"
                    defaultValue={quotaMB}
                    disabled={preview}
                  />
                </label>
                <SubmitButton pendingTh="กำลังบันทึก…" disabled={preview}>
                  <T th="บันทึกโควตา" />
                </SubmitButton>
              </form>
            ) : (
              <p className="chart-note">
                <T th="เพดานปัจจุบัน" />: {quotaLabel} · <T th="เฉพาะเจ้าของ workspace เปลี่ยนได้" />
              </p>
            )}
          </div>

          <div className="card" id="workspace-members">
            <div className="card-head">
              <h3>Workspace members</h3>
              <span className="chart-note">
                {trTemplate(lang, "{count} คน", { count: String(members.length) })} ·{" "}
                {workspace.name}
              </span>
            </div>

            {generatedWorkspaceInvite ? (
              <div className="invite-link">
                <b>
                  <T th="ลิงก์เชิญ workspace (ใช้ได้ครั้งเดียว)" />
                </b>
                <input
                  readOnly
                  value={`${siteBase}/live/join/${generatedWorkspaceInvite}`}
                  aria-label="workspace invite link"
                />
              </div>
            ) : null}

            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{tr(lang, "สมาชิก")}</th>
                    <th scope="col">{tr(lang, "บทบาท")}</th>
                    {canManageMembers ? <th scope="col">{tr(lang, "จัดการ")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.userId}>
                      <td>
                        {member.email || member.userId.slice(0, 8)}
                        {member.isOwner ? " · owner" : ""}
                      </td>
                      <td>
                        {member.isOwner ? (
                          "owner"
                        ) : canManageMembers && member.roleId ? (
                          <form action={changeWorkspaceMemberRole} className="cluster cluster-sm">
                            <input type="hidden" name="userId" value={member.userId} />
                            <select name="roleId" defaultValue={member.roleId} aria-label="role">
                              {roles.map((role) => (
                                <option key={role.id} value={role.id}>
                                  {role.name}
                                </option>
                              ))}
                            </select>
                            <SubmitButton className="mini-btn" pendingTh="กำลังบันทึก…">
                              <T th="บันทึก" />
                            </SubmitButton>
                          </form>
                        ) : (
                          member.roleName
                        )}
                      </td>
                      {canManageMembers ? (
                        <td>
                          {member.isOwner ? null : (
                            <ConfirmForm
                              action={removeWorkspaceMember}
                              title={tr(lang, "ลบสมาชิก")}
                              message={tr(
                                lang,
                                "สิทธิ์การเข้าถึงของสมาชิกนี้จะถูกยกเลิกทันที และต้องได้รับคำเชิญใหม่เพื่อเข้าร่วมอีกครั้ง",
                              )}
                              confirmLabel={tr(lang, "นำออก")}
                            >
                              <input type="hidden" name="userId" value={member.userId} />
                              <button className="mini-btn danger" type="submit">
                                {tr(lang, "ลบ")}
                              </button>
                            </ConfirmForm>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canManageMembers ? (
              <form action={inviteWorkspaceMember} className="workspace-form">
                <b>
                  <T th="เชิญสมาชิก (account ต้องมีอยู่แล้ว)" />
                </b>
                <label>
                  <T th="อีเมล (เว้นว่าง = ลิงก์เปิด)" />
                  <input name="email" type="email" placeholder="member@example.com" />
                </label>
                <label>
                  <T th="บทบาท" />
                  <select
                    name="roleId"
                    required
                    defaultValue={roles.find((role) => !role.isSystem)?.id}
                  >
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <T th="อายุลิงก์" />
                  <select name="days" defaultValue="7">
                    {dayOptions}
                  </select>
                </label>
                <SubmitButton pendingTh="กำลังสร้าง…">
                  <T th="สร้างลิงก์เชิญ" />
                </SubmitButton>
              </form>
            ) : null}

            {invites.length ? (
              <div className="workspace-sub">
                <b>
                  <T th="คำเชิญที่ยังไม่ถูกใช้" />
                </b>
                <ul className="latest-list">
                  {invites.map((invite) => (
                    <li key={invite.id}>
                      <span>
                        {invite.roleName}
                        {invite.email ? ` · ${invite.email}` : ` · ${tr(lang, "ลิงก์เปิด")}`}
                        {` · ${trTemplate(lang, "หมดอายุ {date}", {
                          date: new Date(invite.expiresAt).toLocaleDateString(
                            lang === "en" ? "en-US" : "th-TH",
                          ),
                        })}`}
                      </span>
                      <ConfirmForm
                        action={revokeWorkspaceInvite}
                        title={tr(lang, "ยกเลิกคำเชิญ")}
                        message={tr(
                          lang,
                          "ลิงก์คำเชิญนี้จะหยุดทำงานทันทีและไม่สามารถนำกลับมาใช้ได้อีก",
                        )}
                        confirmLabel={tr(lang, "เพิกถอน")}
                      >
                        <input type="hidden" name="id" value={invite.id} />
                        <button className="mini-btn danger" type="submit">
                          <T th="ยกเลิกคำเชิญ" />
                        </button>
                      </ConfirmForm>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {showShare && canManageShares ? (
        <div className="card" id="workspace-shares">
          <div className="card-head">
            <h3>Client share links</h3>
            <span className="chart-note">read-only · revocable · no account</span>
          </div>
          {shareLink ? (
            <div className="invite-link">
              <b>
                <T th="ลิงก์แชร์ลูกค้า (แสดงครั้งเดียว)" />
              </b>
              <input
                readOnly
                value={`${siteBase}/share/${shareLink}`}
                aria-label="client share link"
              />
            </div>
          ) : null}
          {shares.length ? (
            <ul className="latest-list">
              {shares.map((share) => (
                <li key={share.id}>
                  <span>
                    {tr(lang, shareKeywordLabel(share.keywords))} ·{" "}
                    {tr(lang, share.allowDownloads ? "โหลดได้" : "โหลดไม่ได้")} ·{" "}
                    {trTemplate(lang, "หมดอายุ {date}", {
                      date: new Date(share.expiresAt).toLocaleDateString(
                        lang === "en" ? "en-US" : "th-TH",
                      ),
                    })}{" "}
                    · {trTemplate(lang, "เปิด {count} ครั้ง", { count: String(share.viewCount) })}
                  </span>
                  <ConfirmForm
                    action={revokeShareLink}
                    title={tr(lang, "ยกเลิกลิงก์แชร์")}
                    message={tr(
                      lang,
                      "ลิงก์สำหรับลูกค้าจะหยุดทำงานทันทีและกู้คืนไม่ได้ หากต้องการแชร์ต้องสร้างลิงก์ใหม่",
                    )}
                    confirmLabel={tr(lang, "เพิกถอน")}
                  >
                    <input type="hidden" name="id" value={share.id} />
                    <button className="mini-btn danger" type="submit">
                      {tr(lang, "เพิกถอน")}
                    </button>
                  </ConfirmForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="chart-note">
              <T th="ยังไม่มีลิงก์แชร์" />
            </p>
          )}
          <form action={createShareLink} className="workspace-form">
            <label>
              <T th="คีย์เวิร์ด (เว้นว่าง = ทุกคีย์เวิร์ด)" />
              <input name="keywords" placeholder={tr(lang, "การตลาดดิจิทัล, SEO")} />
            </label>
            <label>
              <T th="อายุลิงก์" />
              <select name="days" defaultValue="7">
                {dayOptions}
              </select>
            </label>
            <label className="perm-option">
              <input type="checkbox" name="allowDownloads" />
              <T th="อนุญาตให้ลูกค้าโหลด CSV" />
            </label>
            <SubmitButton pendingTh="กำลังสร้าง…">
              <T th="สร้างลิงก์แชร์" />
            </SubmitButton>
          </form>
        </div>
      ) : null}

      {showWorkspace ? (
        <>
          <div className="card" id="workspace-roles">
            <div className="card-head">
              <h3>Roles</h3>
              <span className="chart-note">
                <T th="owner-only actions ถูกกันไว้" />
              </span>
            </div>
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{tr(lang, "ชื่อ role")}</th>
                    <th scope="col">{tr(lang, "สิทธิ์")}</th>
                    {workspace.isOwner ? <th scope="col">{tr(lang, "จัดการ")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role) => (
                    <tr key={role.id}>
                      <td>{role.name}</td>
                      <td className="role-perms">{role.permissions.join(", ")}</td>
                      {workspace.isOwner ? (
                        <td>
                          {role.isSystem ? (
                            <span className="chart-note">system</span>
                          ) : (
                            <ConfirmForm
                              action={deleteWorkspaceRole}
                              title={tr(lang, "ลบ role")}
                              message={tr(
                                lang,
                                "การลบ role นี้อาจทำให้สมาชิกที่ใช้อยู่ไม่มีสิทธิ์และไม่สามารถกู้คืนได้",
                              )}
                              confirmLabel={tr(lang, "ลบ")}
                            >
                              <input type="hidden" name="id" value={role.id} />
                              <button className="mini-btn danger" type="submit">
                                {tr(lang, "ลบ")}
                              </button>
                            </ConfirmForm>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {workspace.isOwner ? (
              <details className="workspace-form">
                <summary className="btn btn-ghost">{tr(lang, "+ สร้าง custom role")}</summary>
                <form action={createWorkspaceRole}>
                  <label>
                    {tr(lang, "ชื่อ role")}
                    <input
                      name="name"
                      required
                      maxLength={32}
                      placeholder={tr(lang, "เช่น analyst")}
                    />
                  </label>
                  <div className="perm-grid">
                    {DELEGABLE.map((permission) => (
                      <label key={permission} className="perm-option">
                        <input type="checkbox" name="permissions" value={permission} />
                        {permission}
                      </label>
                    ))}
                  </div>
                  <SubmitButton pendingTh="กำลังสร้าง…">{tr(lang, "สร้าง role")}</SubmitButton>
                </form>
              </details>
            ) : null}
          </div>

          {platformOwner ? (
            <div className="card" id="account-invites">
              <div className="card-head">
                <h3>Account invites</h3>
                <span className="chart-note">owner only · one link per person</span>
              </div>
              {generatedAccountInvite ? (
                <div className="invite-link">
                  <b>
                    <T th="ลิงก์สมัคร account (หนึ่งอีเมล หนึ่งครั้ง)" />
                  </b>
                  <input
                    readOnly
                    value={`${siteBase}/join/${generatedAccountInvite}`}
                    aria-label="account invite link"
                  />
                </div>
              ) : null}
              <form action={inviteAccount} className="workspace-form">
                <label>
                  <T th="อายุลิงก์" />
                  <select name="days" defaultValue="7">
                    {dayOptions}
                  </select>
                </label>
                <SubmitButton pendingTh="กำลังสร้าง…">
                  <T th="สร้างลิงก์สมัคร" />
                </SubmitButton>
              </form>
              {accountInvites.length ? (
                <div className="workspace-sub">
                  <b>
                    <T th="Account invites ที่ยังไม่ถูกใช้" />
                  </b>
                  <ul className="latest-list">
                    {accountInvites.map((invite) => (
                      <li key={invite.id}>
                        <span>
                          {invite.email ?? "Open link (first email binds)"} · expires{" "}
                          {new Date(invite.expiresAt).toLocaleDateString("en-US")}
                        </span>
                        <ConfirmForm
                          action={revokeAccountInviteAction}
                          title={tr(lang, "ยกเลิกคำเชิญ")}
                          message={tr(
                            lang,
                            "ลิงก์สมัครบัญชีนี้จะหยุดทำงานทันทีและใช้ซ้ำไม่ได้ หากต้องการเชิญใหม่ต้องสร้างลิงก์ใหม่",
                          )}
                          confirmLabel={tr(lang, "เพิกถอน")}
                        >
                          <input type="hidden" name="id" value={invite.id} />
                          <button className="mini-btn danger" type="submit">
                            {tr(lang, "เพิกถอน")}
                          </button>
                        </ConfirmForm>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="chart-note chart-note-wrap">
                <T th="สร้างใหม่ทีละคน: ผู้รับเปิดลิงก์ → กรอกอีเมล → กด magic link ยืนยัน → ตั้งรหัสผ่าน → ได้ workspace ว่างของตัวเอง" />{" "}
                {preview ? null : (
                  <>
                    {" "}
                    · <Link href="/login">{tr(lang, "ไปหน้า login")}</Link>
                  </>
                )}
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
  return preview ? (
    <fieldset disabled className="fieldset-stack">
      {content}
    </fieldset>
  ) : (
    content
  );
}
