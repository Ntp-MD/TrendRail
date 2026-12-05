import Link from "next/link";

import { acceptInviteFromLink } from "@/app/live/(shell)/workspace-admin-actions";
import { BrandLogo } from "@/components/brand-logo";
import { SubmitButton } from "@/components/submit-button";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { lookupWorkspaceInvite } from "@/lib/workspaces/invites";

export const dynamic = "force-dynamic";

export default async function JoinWorkspacePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await lookupWorkspaceInvite(token);

  let email = "";
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    email = user?.email ?? "";
  } catch {
    // The proxy already requires a session; keep the message readable.
  }

  const invalid = invite?.state !== "valid";
  const emailMismatch = Boolean(invite?.email && email && invite.email !== email);

  return (
    <main className="client-shell invite-route invite-workspace" lang="th">
      <BrandLogo />
      <section className="invite-sheet" aria-labelledby="invite-workspace-title">
        <header>
          <h1 id="invite-workspace-title">เข้าร่วม workspace</h1>
        </header>
        <div className="invite-body">
          {invalid ? (
            <p className="client-empty">ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว</p>
          ) : (
            <>
              <p className="invite-workspace-detail">
                เชิญเข้าร่วม <b>{invite.workspaceName}</b> ในบทบาท <b>{invite.roleName}</b>
              </p>
              {emailMismatch ? (
                <p className="login-alert login-alert-err" role="alert">
                  ลิงก์นี้ล็อกไว้สำหรับ {invite.email} แต่คุณ login ด้วย {email}
                </p>
              ) : (
                <form action={acceptInviteFromLink}>
                  <input type="hidden" name="token" value={token} />
                  <SubmitButton pendingTh="กำลังเข้าร่วม…">ยอมรับคำเชิญ</SubmitButton>
                </form>
              )}
            </>
          )}
          <footer className="invite-foot">
            <Link href="/live">กลับหน้าแอป</Link>
          </footer>
        </div>
      </section>
    </main>
  );
}
