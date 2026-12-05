import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/brand-logo";
import { ProcessForm } from "@/components/live/process-form";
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
      <main className="client-shell invite-route invite-complete" lang="th">
        <BrandLogo />
        <section className="invite-sheet" aria-labelledby="invite-complete-title">
          <header>
            <h1 id="invite-complete-title">ลิงก์เชิญนี้ใช้ไม่ได้แล้ว</h1>
          </header>
          <div className="invite-body">
            <p className="client-empty">ลิงก์อาจถูกใช้ไปแล้ว หมดอายุ หรือถูกยกเลิก</p>
            <p className="client-empty">
              <Link className="btn btn-primary" href="/login">
                ไปหน้า login
              </Link>
            </p>
          </div>
        </section>
      </main>
    );
  }

  const emailMismatch = normalizeEmail(invite.email) !== normalizeEmail(user.email);

  return (
    <main className="client-shell invite-route invite-complete" lang="th">
      <BrandLogo />
      <section className="invite-sheet" aria-labelledby="invite-complete-title">
        <header>
          <h1 id="invite-complete-title">ยืนยันอีเมลสำเร็จ</h1>
        </header>
        <div className="invite-body">
          {emailMismatch ? (
            <p className="login-alert login-alert-err" role="alert">
              ลิงก์นี้ผูกกับ {invite.email} แต่คุณ login ด้วย {user.email}
            </p>
          ) : (
            <>
              <p className="client-empty">
                อีเมล <b>{user.email}</b> ยืนยันแล้ว — ตั้งรหัสผ่านสำหรับ login ครั้งต่อไป แล้วระบบจะสร้าง
                workspace ว่างของคุณให้
              </p>
              {error ? (
                <p className="login-alert login-alert-err" role="alert">
                  {ERRORS[error] ?? "เกิดข้อผิดพลาด"}
                </p>
              ) : null}
              <ProcessForm
                action={completeAccountInvite}
                className="workspace-form"
                title="กำลังตั้งค่าบัญชีและพื้นที่ทำงาน…"
                subtitle="กำลังสร้าง workspace และเข้าสู่ระบบ"
              >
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
                <SubmitButton pendingTh="กำลังตั้งค่า…">ยืนยันและเข้า workspace ของฉัน</SubmitButton>
              </ProcessForm>
            </>
          )}
          <footer className="invite-foot">
            <Link href="/login">ไปหน้า login</Link>
          </footer>
        </div>
      </section>
    </main>
  );
}
