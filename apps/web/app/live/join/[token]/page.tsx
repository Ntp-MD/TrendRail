import Link from "next/link";

import { acceptInviteFromLink } from "@/app/live/(shell)/workspace-admin-actions";
import { BrandLogo } from "@/components/brand-logo";
import { SubmitButton } from "@/components/submit-button";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { lookupWorkspaceInvite } from "@/lib/workspaces/invites";

export const dynamic = "force-dynamic";

export default async function JoinWorkspacePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, lang] = await Promise.all([params, getLang()]);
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

  const inviteEmail = invite?.email?.trim().toLowerCase() ?? "";
  const userEmail = email.trim().toLowerCase();
  const invalid = invite?.state !== "valid";
  const emailMismatch = Boolean(inviteEmail && userEmail && inviteEmail !== userEmail);

  return (
    <main className="client-shell invite-route invite-workspace" lang={lang}>
      <BrandLogo />
      <section className="invite-sheet" aria-labelledby="invite-workspace-title">
        <header>
          <h1 id="invite-workspace-title">{tr(lang, "เข้าร่วม workspace")}</h1>
        </header>
        <div className="invite-body">
          {invalid ? (
            <p className="client-empty">
              {tr(lang, "ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว")}
            </p>
          ) : (
            <>
              <p className="invite-workspace-detail">
                {tr(lang, "เชิญเข้าร่วม")} <b>{invite.workspaceName}</b> {tr(lang, "ในบทบาท")}{" "}
                <b>{invite.roleName}</b>
              </p>
              {emailMismatch ? (
                <p className="login-alert login-alert-err" role="alert">
                  {tr(lang, "ลิงก์นี้ล็อกไว้สำหรับ")} {invite.email}{" "}
                  {tr(lang, "แต่คุณ login ด้วย")} {email}
                </p>
              ) : (
                <form action={acceptInviteFromLink}>
                  <input type="hidden" name="token" value={token} />
                  <SubmitButton pendingTh={tr(lang, "กำลังเข้าร่วม…")}>
                    {tr(lang, "ยอมรับคำเชิญ")}
                  </SubmitButton>
                </form>
              )}
            </>
          )}
          <footer className="invite-foot">
            <Link href="/live">{tr(lang, "กลับหน้าแอป")}</Link>
          </footer>
        </div>
      </section>
    </main>
  );
}
