import Link from "next/link";
import { redirect } from "next/navigation";

import { SubmitButton } from "@/components/submit-button";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { lookupAccountInvite } from "@/lib/workspaces/invites";
import { normalizeEmail } from "@/lib/workspaces/invites-core";

import { completeAccountInvite } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  password: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  confirm: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
};

export default async function CompleteInvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect(`/login?next=${encodeURIComponent(`/join/${token}/complete`)}`);

  const invite = await lookupAccountInvite(token);
  if (invite?.state !== "valid" || !invite.email) {
    return (
      <main className="client-shell">
        <link rel="stylesheet" href="/assets/css/variables.css" />
        <link rel="stylesheet" href="/assets/css/base.css" />
        <link rel="stylesheet" href="/assets/css/component.css" />
        <link rel="stylesheet" href="/assets/css/layout.css" />
        <link rel="stylesheet" href="/assets/css/summary.css" />
        <div className="client-card">
          <h1>ลิงก์เชิญนี้ใช้ไม่ได้แล้ว</h1>
          <p className="client-empty">ลิงก์อาจถูกใช้ไปแล้ว หมดอายุ หรือถูกยกเลิก</p>
          <p className="client-empty">
            <Link href="/login">ไปหน้า login</Link>
          </p>
        </div>
      </main>
    );
  }

  const emailMismatch = normalizeEmail(invite.email) !== normalizeEmail(user.email);

  return (
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>ยืนยันอีเมลสำเร็จ</h1>
        {emailMismatch ? (
          <p className="client-empty">
            ลิงก์นี้ผูกกับ {invite.email} แต่คุณ login ด้วย {user.email}
          </p>
        ) : (
          <>
            <p className="client-empty">
              อีเมล <b>{user.email}</b> ยืนยันแล้ว — ตั้งรหัสผ่านสำหรับ login ครั้งต่อไป แล้วระบบจะสร้าง workspace
              ว่างของคุณให้
            </p>
            {error ? <p className="client-empty">{ERRORS[error] ?? "เกิดข้อผิดพลาด"}</p> : null}
            <form action={completeAccountInvite} className="workspace-form">
              <input type="hidden" name="token" value={token} />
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
              <SubmitButton pendingTh="กำลังตั้งค่า…">
                ยืนยันและเข้า workspace ของฉัน
              </SubmitButton>
            </form>
          </>
        )}
        <p className="client-empty">
          <Link href="/login">ไปหน้า login</Link>
        </p>
      </div>
    </main>
  );
}
