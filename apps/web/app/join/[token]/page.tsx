import Link from "next/link";

import { lookupAccountInvite } from "@/lib/workspaces/invites";

import { completeAccountSignup } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "ลิงก์เชิญไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว",
  password: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  confirm: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  exists: "อีเมลนี้มี account อยู่แล้ว — เข้าสู่ระบบแทน",
  create: "สร้าง account ไม่สำเร็จ กรุณาลองใหม่",
};

export default async function JoinAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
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
        <h1>สมัครสมาชิก TrendRail</h1>
        {invalid ? (
          <p className="client-empty">ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว</p>
        ) : (
          <>
            <p className="client-empty">
              Account นี้เข้าได้เฉพาะเมื่อได้รับคำเชิญเท่านั้น · อีเมลที่ผูกไว้: <b>{invite.email}</b>
            </p>
            {error ? <p className="client-empty">{ERRORS[error] ?? "เกิดข้อผิดพลาด"}</p> : null}
            <form action={completeAccountSignup} className="workspace-form">
              <input type="hidden" name="token" value={token} />
              <label>
                อีเมล
                <input type="email" value={invite.email} readOnly disabled />
              </label>
              <label>
                ตั้งรหัสผ่าน
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <label>
                ยืนยันรหัสผ่าน
                <input
                  name="confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <button className="btn btn-primary" type="submit">
                สมัครและเข้า workspace
              </button>
            </form>
          </>
        )}
        <p className="client-empty">
          มี account แล้ว? <Link href="/login?password=1">เข้าสู่ระบบ</Link>
        </p>
      </div>
    </main>
  );
}
