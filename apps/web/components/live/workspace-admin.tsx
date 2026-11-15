import Link from "next/link";

import {
  archiveOwnedWorkspace,
  changeWorkspaceMemberRole,
  createOwnedWorkspace,
  createShareLink,
  createWorkspaceRole,
  deleteWorkspaceRole,
  inviteAccount,
  inviteWorkspaceMember,
  leaveWorkspace,
  removeWorkspaceMember,
  restoreOwnedWorkspace,
  revokeAccountInviteAction,
  revokeShareLink,
  revokeWorkspaceInvite,
} from "@/app/live/(shell)/workspace-admin-actions";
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

const DAY_OPTIONS = SHARE_EXPIRY_DAYS.map((days) => (
  <option key={days} value={days}>
    {days} วัน
  </option>
));

const WORKSPACE_ERRORS: Record<string, string> = {
  "limit-owned": "ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อน",
  "limit-shared": "คุณเป็นสมาชิก workspace ของคนอื่นครบ 2/2 แล้ว",
  name: "กรุณากรอกชื่อ workspace",
  "last-workspace":
    "นี่คือ workspace สุดท้ายของคุณ — สร้างหรือเข้าร่วม workspace อื่นก่อนจึงจะเก็บถาวรได้",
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
}) {
  const canManageShares = workspace.isOwner || workspace.permissions.includes("sharing.manage");
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trendrail.vercel.app").replace(
    /\/$/,
    "",
  );
  const [roles, members, invites, owned, shares, accountInvites] = await Promise.all([
    listWorkspaceRoles(workspace.workspaceId),
    listWorkspaceMembers(workspace.workspaceId),
    listPendingWorkspaceInvites(workspace.workspaceId),
    accountId
      ? listAccountWorkspaces(accountId)
      : Promise.resolve([] as Awaited<ReturnType<typeof listAccountWorkspaces>>),
    canManageShares ? listWorkspaceShares(workspace.workspaceId) : Promise.resolve([]),
    platformOwner ? listAccountInvites() : Promise.resolve([]),
  ]);
  const canManageMembers = workspace.isOwner || workspace.permissions.includes("members.manage");
  const slots = workspaceSlotState({
    owned: memberships.filter((membership) => membership.isOwner).length,
    shared: memberships.filter((membership) => !membership.isOwner).length,
  });
  const archived = owned.filter((entry) => entry.archivedAt);

  return (
    <>
      <div className="card" style={{ marginTop: 12 }} id="workspace-manager">
        <div className="card-head">
          <h3>Workspaces</h3>
          <span className="chart-note">{slots.summary}</span>
        </div>
        {workspaceError ? (
          <p className="chart-note">
            {WORKSPACE_ERRORS[workspaceError] ?? WORKSPACE_ERRORS.workspace}
          </p>
        ) : null}
        {workspaceArchived ? <p className="chart-note">เก็บ workspace เข้าคลังแล้ว</p> : null}
        {workspaceRestored ? <p className="chart-note">กู้ workspace กลับมาแล้ว</p> : null}

        <div className="tbl-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Workspace</th>
                <th scope="col">บทบาท</th>
                <th scope="col">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {memberships.map((membership) => (
                <tr key={membership.workspaceId}>
                  <td>{membership.name}</td>
                  <td>{membership.isOwner ? "owner" : (membership.roleName ?? "member")}</td>
                  <td>
                    {membership.workspaceId === workspace.workspaceId ? "กำลังใช้งาน" : ""}
                    {membership.isOwner ? (
                      <form action={archiveOwnedWorkspace} className="inline-form">
                        <input type="hidden" name="id" value={membership.workspaceId} />
                        <button className="mini-btn danger" type="submit">
                          เก็บถาวร
                        </button>
                      </form>
                    ) : (
                      <form action={leaveWorkspace} className="inline-form">
                        <input type="hidden" name="id" value={membership.workspaceId} />
                        <button className="mini-btn danger" type="submit">
                          Leave
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {archived.length ? (
          <div className="workspace-sub">
            <b>Workspace ที่เก็บถาวร</b>
            <ul className="latest-list">
              {archived.map((entry) => (
                <li key={entry.id}>
                  <span>{entry.name}</span>
                  <form action={restoreOwnedWorkspace}>
                    <input type="hidden" name="id" value={entry.id} />
                    <button className="mini-btn" type="submit">
                      กู้คืน
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {slots.canCreateOwned ? (
          <form action={createOwnedWorkspace} className="workspace-form">
            <b>
              สร้าง workspace ใหม่ ({slots.owned}/{slots.owned + slots.ownedRemaining})
            </b>
            <label>
              ชื่อ workspace
              <input name="name" required maxLength={80} placeholder="เช่น ITOPPLUS" />
            </label>
            <button className="btn btn-primary" type="submit">
              สร้าง workspace
            </button>
          </form>
        ) : (
          <p className="chart-note">
            ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อนจึงจะสร้างใหม่ได้
          </p>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }} id="workspace-members">
        <div className="card-head">
          <h3>Workspace members</h3>
          <span className="chart-note">
            {members.length} คน · {workspace.name}
          </span>
        </div>

        {generatedWorkspaceInvite ? (
          <div className="invite-link">
            <b>ลิงก์เชิญ workspace (ใช้ได้ครั้งเดียว)</b>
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
                <th scope="col">สมาชิก</th>
                <th scope="col">บทบาท</th>
                {canManageMembers ? <th scope="col">จัดการ</th> : null}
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
                      <form action={changeWorkspaceMemberRole} className="inline-form">
                        <input type="hidden" name="userId" value={member.userId} />
                        <select name="roleId" defaultValue={member.roleId} aria-label="role">
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                        <button className="mini-btn" type="submit">
                          บันทึก
                        </button>
                      </form>
                    ) : (
                      member.roleName
                    )}
                  </td>
                  {canManageMembers ? (
                    <td>
                      {member.isOwner ? null : (
                        <form action={removeWorkspaceMember}>
                          <input type="hidden" name="userId" value={member.userId} />
                          <button className="mini-btn danger" type="submit">
                            ลบ
                          </button>
                        </form>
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
            <b>เชิญสมาชิก (account ต้องมีอยู่แล้ว)</b>
            <label>
              อีเมล (เว้นว่าง = ลิงก์เปิด)
              <input name="email" type="email" placeholder="member@example.com" />
            </label>
            <label>
              บทบาท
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
              อายุลิงก์
              <select name="days" defaultValue="7">
                {DAY_OPTIONS}
              </select>
            </label>
            <button className="btn btn-primary" type="submit">
              สร้างลิงก์เชิญ
            </button>
          </form>
        ) : null}

        {invites.length ? (
          <div className="workspace-sub">
            <b>คำเชิญที่ยังไม่ถูกใช้</b>
            <ul className="latest-list">
              {invites.map((invite) => (
                <li key={invite.id}>
                  <span>
                    {invite.roleName}
                    {invite.email ? ` · ${invite.email}` : " · ลิงก์เปิด"}
                    {` · หมดอายุ ${new Date(invite.expiresAt).toLocaleDateString("th-TH")}`}
                  </span>
                  <form action={revokeWorkspaceInvite}>
                    <input type="hidden" name="id" value={invite.id} />
                    <button className="mini-btn danger" type="submit">
                      ยกเลิกคำเชิญ
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {canManageShares ? (
        <div className="card" style={{ marginTop: 12 }} id="workspace-shares">
          <div className="card-head">
            <h3>Client share links</h3>
            <span className="chart-note">read-only · revocable · no account</span>
          </div>
          {shareLink ? (
            <div className="invite-link">
              <b>ลิงก์แชร์ลูกค้า (แสดงครั้งเดียว)</b>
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
                    {shareKeywordLabel(share.keywords)} ·{" "}
                    {share.allowDownloads ? "โหลดได้" : "โหลดไม่ได้"} · หมดอายุ{" "}
                    {new Date(share.expiresAt).toLocaleDateString("th-TH")} · เปิด {share.viewCount}{" "}
                    ครั้ง
                  </span>
                  <form action={revokeShareLink}>
                    <input type="hidden" name="id" value={share.id} />
                    <button className="mini-btn danger" type="submit">
                      revoke
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="chart-note">ยังไม่มีลิงก์แชร์</p>
          )}
          <form action={createShareLink} className="workspace-form">
            <label>
              คีย์เวิร์ด (เว้นว่าง = ทุกคีย์เวิร์ด)
              <input name="keywords" placeholder="การตลาดดิจิทัล, SEO" />
            </label>
            <label>
              อายุลิงก์
              <select name="days" defaultValue="7">
                {DAY_OPTIONS}
              </select>
            </label>
            <label className="perm-option">
              <input type="checkbox" name="allowDownloads" />
              อนุญาตให้ลูกค้าโหลด CSV
            </label>
            <button className="btn btn-primary" type="submit">
              สร้างลิงก์แชร์
            </button>
          </form>
        </div>
      ) : null}

      <div className="card" style={{ marginTop: 12 }} id="workspace-roles">
        <div className="card-head">
          <h3>Roles</h3>
          <span className="chart-note">owner-only actions ถูกกันไว้</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">ชื่อ role</th>
                <th scope="col">สิทธิ์</th>
                {workspace.isOwner ? <th scope="col">จัดการ</th> : null}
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
                        <form action={deleteWorkspaceRole}>
                          <input type="hidden" name="id" value={role.id} />
                          <button className="mini-btn danger" type="submit">
                            ลบ
                          </button>
                        </form>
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
            <summary className="btn btn-ghost">+ สร้าง custom role</summary>
            <form action={createWorkspaceRole}>
              <label>
                ชื่อ role
                <input name="name" required maxLength={32} placeholder="เช่น analyst" />
              </label>
              <div className="perm-grid">
                {DELEGABLE.map((permission) => (
                  <label key={permission} className="perm-option">
                    <input type="checkbox" name="permissions" value={permission} />
                    {permission}
                  </label>
                ))}
              </div>
              <button className="btn btn-primary" type="submit">
                สร้าง role
              </button>
            </form>
          </details>
        ) : null}
      </div>

      {platformOwner ? (
        <div className="card" style={{ marginTop: 12 }} id="account-invites">
          <div className="card-head">
            <h3>Account invites</h3>
            <span className="chart-note">owner only · one link per person</span>
          </div>
          {generatedAccountInvite ? (
            <div className="invite-link">
              <b>ลิงก์สมัคร account (หนึ่งอีเมล หนึ่งครั้ง)</b>
              <input
                readOnly
                value={`${siteBase}/join/${generatedAccountInvite}`}
                aria-label="account invite link"
              />
            </div>
          ) : null}
          <form action={inviteAccount} className="workspace-form">
            <label>
              อายุลิงก์
              <select name="days" defaultValue="7">
                {DAY_OPTIONS}
              </select>
            </label>
            <button className="btn btn-primary" type="submit">
              สร้างลิงก์สมัคร
            </button>
          </form>
          {accountInvites.length ? (
            <div className="workspace-sub">
              <b>Account invites ที่ยังไม่ถูกใช้</b>
              <ul className="latest-list">
                {accountInvites.map((invite) => (
                  <li key={invite.id}>
                    <span>
                      {invite.email ?? "Open link (first email binds)"} · expires{" "}
                      {new Date(invite.expiresAt).toLocaleDateString("en-US")}
                    </span>
                    <form action={revokeAccountInviteAction}>
                      <input type="hidden" name="id" value={invite.id} />
                      <button className="mini-btn danger" type="submit">
                        Revoke
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="chart-note">
            สร้างใหม่ทีละคน: ผู้รับเปิดลิงก์ → กรอกอีเมล → กด magic link ยืนยัน → ตั้งรหัสผ่าน → ได้ workspace
            ว่างของตัวเอง · <Link href="/login">ไปหน้า login</Link>
          </p>
        </div>
      ) : null}
    </>
  );
}
