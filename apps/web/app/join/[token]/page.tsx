import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { SubmitButton } from "@/components/submit-button";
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
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <main className="notice-shell">
        <Link className="notice-brand" href="/">
          <BrandLogo />
        </Link>
        <section className="card notice-card">
          <span className="notice-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5" />
              <path d="M12 16h.01" />
            </svg>
          </span>
          <span className="notice-eyebrow">Account invite</span>
          <h1 className="notice-title">{invalid ? "ลิงก์เชิญใช้งานไม่ได้" : "เข้าร่วม TrendRail"}</h1>
          {invalid ? (
            <>
              <p className="notice-copy">ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว</p>
              <div className="notice-actions">
                <Link className="btn btn-primary" href="/login">
                  ไปที่หน้าเข้าสู่ระบบ
                </Link>
              </div>
            </>
          ) : sent ? (
            <>
              <p className="notice-copy">
                ส่งลิงก์ยืนยันไปที่ <b>{email ?? invite.email}</b> แล้ว กรุณาเปิดอีเมลและกดลิงก์ เพื่อยืนยันตัวตน
              </p>
              <p className="notice-copy">
                ลิงก์เชิญนี้ใช้ได้กับอีเมลนี้เท่านั้น — หลังยืนยันแล้วคุณจะได้ workspace ว่างของตัวเอง
              </p>
              <div className="notice-actions">
                <Link className="btn btn-ghost" href="/login">
                  กลับหน้าเข้าสู่ระบบ
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="notice-copy">
                TrendRail เปิดรับเฉพาะผู้ที่ได้รับ invite จากเจ้าของเท่านั้น กรอกอีเมลเพื่อรับลิงก์ยืนยันตัวตน (magic
                link)
              </p>
              {error ? (
                <div className="login-alert login-alert-err" role="alert">
                  {ERRORS[error] ?? "เกิดข้อผิดพลาด"}
                </div>
              ) : null}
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
                <SubmitButton pendingTh="กำลังส่งลิงก์…">
                  ส่งลิงก์ยืนยันไปที่อีเมล
                </SubmitButton>
              </form>
              <p className="notice-copy">ลิงก์เชิญหนึ่งลิงก์ใช้ได้กับหนึ่งอีเมลเท่านั้น และใช้ได้ครั้งเดียว</p>
            </>
          )}
          <p className="notice-copy">
            มี account แล้ว? <Link href="/login">เข้าสู่ระบบ</Link>
          </p>
        </section>
      </main>
    </>
  );
}
