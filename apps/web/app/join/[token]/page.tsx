import Link from "next/link";

import { lookupAccountInvite } from "@/lib/workspaces/invites";

import { sendAccountInviteLink } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "ลิงก์เชิญไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว",
  email: "กรุณากรอกอีเมลให้ถูกต้อง",
  bound: "ลิงก์นี้ถูกใช้กับอีเมลอื่นแล้ว — ต้องขอ invite ใหม่จากเจ้าของ",
  send: "ส่งลิงก์ยืนยันไม่สำเร็จ กรุณาลองใหม่",
  session: "ลิงก์ยืนยันหมดอายุหรือเปิดไม่ถูกวิธี — กรุณากดลิงก์ในอีเมลใหม่",
  password: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  confirm: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  claimed: "ลิงก์เชิญนี้ถูกใช้ไปแล้ว",
  "has-workspace": "อีเมลนี้มี workspace ของตัวเองแล้ว — ไม่สามารถใช้ account invite ซ้ำได้",
};

export default async function JoinAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; sent?: string; email?: string }>;
}) {
  const { token } = await params;
  const { error, sent, email } = await searchParams;
  const invite = await lookupAccountInvite(token);
  const invalid = invite?.state !== "valid";

  return (
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>เข้าร่วม TrendRail</h1>
        {invalid ? (
          <p className="client-empty">ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว</p>
        ) : sent ? (
          <>
            <p className="client-empty">
              ส่งลิงก์ยืนยันไปที่ <b>{email ?? invite.email}</b> แล้ว กรุณาเปิดอีเมลและกดลิงก์เพื่อยืนยันตัวตน
            </p>
            <p className="client-empty">
              ลิงก์เชิญนี้ใช้ได้กับอีเมลนี้เท่านั้น — หลังยืนยันแล้วคุณจะได้ workspace ว่างของตัวเอง
            </p>
            <p className="client-empty">
              <Link href="/login">← กลับหน้า login</Link>
            </p>
          </>
        ) : (
          <>
            <p className="client-empty">
              TrendRail เปิดรับเฉพาะผู้ที่ได้รับ invite จากเจ้าของเท่านั้น กรอกอีเมลเพื่อรับลิงก์ยืนยันตัวตน (magic link)
            </p>
            {error ? <p className="client-empty">{ERRORS[error] ?? "เกิดข้อผิดพลาด"}</p> : null}
            <form action={sendAccountInviteLink} className="workspace-form">
              <input type="hidden" name="token" value={token} />
              <label>
                อีเมลของคุณ
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  defaultValue={invite.email ?? ""}
                  readOnly={Boolean(invite.email)}
                  placeholder="you@gmail.com"
                />
              </label>
              <button className="btn btn-primary" type="submit">
                ส่งลิงก์ยืนยันไปที่อีเมล
              </button>
            </form>
            <p className="chart-note">ลิงก์เชิญหนึ่งลิงก์ใช้ได้กับหนึ่งอีเมลเท่านั้น และใช้ได้ครั้งเดียว</p>
          </>
        )}
        <p className="client-empty">
          มี account แล้ว? <Link href="/login">เข้าสู่ระบบ</Link>
        </p>
      </div>
    </main>
  );
}
