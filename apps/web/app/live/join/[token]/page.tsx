import Link from "next/link";

import { acceptInviteFromLink } from "@/app/live/(shell)/workspace-admin-actions";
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
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>เข้าร่วม workspace</h1>
        {invalid ? (
          <p className="client-empty">ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว</p>
        ) : (
          <>
            <p className="client-empty">
              เชิญเข้าร่วม <b>{invite.workspaceName}</b> ในบทบาท <b>{invite.roleName}</b>
            </p>
            {emailMismatch ? (
              <p className="client-empty">
                ลิงก์นี้ล็อกไว้สำหรับ {invite.email} แต่คุณ login ด้วย {email}
              </p>
            ) : (
              <form action={acceptInviteFromLink}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton pendingTh="กำลังเข้าร่วม…">
                  ยอมรับคำเชิญ
                </SubmitButton>
              </form>
            )}
          </>
        )}
        <p className="client-empty">
          <Link href="/live">← กลับหน้าแอป</Link>
        </p>
      </div>
    </main>
  );
}
