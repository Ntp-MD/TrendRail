import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import { BrandLogo } from "@/components/brand-logo";
import { CookieNotice } from "@/components/cookie-notice";
import { T } from "@/components/i18n/language-provider";
import { LanguageToggle } from "@/components/i18n/language-toggle";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { PasswordInput } from "@/components/login/password-input";
import { SubmitButton } from "@/components/submit-button";
import { canAppAccess } from "@/lib/auth/app-access";
import { DEFAULT_NEXT, loginPath, safeNext } from "@/lib/auth/next";
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE } from "@/lib/cookie-notice";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { appVariant } from "@/lib/variant";

import { requestPasswordReset, signInWithGoogle, signInWithPassword } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const lang = await getLang();
  return {
    title: tr(lang, "เข้าสู่ระบบ · TrendRail"),
    description: tr(lang, "การเข้าสู่ระบบสำหรับเจ้าของ TrendRail"),
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; reset?: string }>;
}) {
  const variant = appVariant();
  if (variant !== "prod") redirect(variant === "mockup" ? "/" : "/live");

  const { error, next, reset } = await searchParams;
  const cookieStore = await cookies();
  const noticeVisible = cookieStore.get(COOKIE_NOTICE_COOKIE)?.value !== COOKIE_NOTICE_VALUE;
  const target = safeNext(next);
  const googleEnabled = process.env.GOOGLE_LOGIN_ENABLED === "1";
  const mockupUrl = process.env.NEXT_PUBLIC_MOCKUP_URL ?? "https://trendrail-mockup.vercel.app";

  // Old bookmarks such as /login?next=%2Flive should land on the clean /login.
  if (next && target === DEFAULT_NEXT) {
    redirect(loginPath({ error }));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (await canAppAccess(user?.id, user?.email)) redirect(target);

  return (
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <link rel="stylesheet" href="/assets/css/demo.css" />
      <main className="login-shell">
        <section className="login-brand" aria-labelledby="login-brand-title">
          <div className="login-wordmark">
            <BrandLogo />
          </div>
          <div className="login-brand-body">
            <div className="login-brand-copy">
              <h1 id="login-brand-title">
                <T th="ทุกสัญญาณ." />
                <br />
                <T th="หนึ่งเส้นทาง" />
              </h1>
              <p>
                <T th="เทรนด์ คอนเทนต์ โฆษณา และลีดสำหรับแบรนด์ไทย — รวมอยู่ในคอนโซลเดียว พร้อมสำหรับก้าวต่อไป" />
              </p>
            </div>
            <ul className="login-points">
              <li>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                YouTube, Google News, TikTok, Facebook Ads, TikTok Ads
              </li>
              <li>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                <T th="แชร์แบบอ่านอย่างเดียวให้ลูกค้า" />
              </li>
              <li>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                <T th="บัญชีแบบรับเชิญเท่านั้น · เข้าสู่ระบบด้วยรหัสผ่าน" />
              </li>
            </ul>
          </div>
          <div className="login-brand-bottom">
            <div className="login-brand-foot">
              <span>TrendRail 0.7</span>
              <span>
                <T th="คอนโซลเจ้าของ" />
              </span>
            </div>
            <CookieNotice variant="brand" initialVisible={noticeVisible} />
          </div>
        </section>

        <section className="login-main" aria-labelledby="login-title">
          <div className="login-topbar">
            <div className="login-topbar-control">
              <span className="login-topbar-label">
                <T th="ภาษา" />
              </span>
              <LanguageToggle compact />
            </div>
            <div className="login-topbar-control">
              <span className="login-topbar-label">
                <T th="ลักษณะการแสดงผล" />
              </span>
              <ThemeToggle />
            </div>
          </div>
          <div className="card login-card">
            <div className="login-card-head">
              <h2 id="login-title">
                <T th="เข้าสู่ระบบสู่ TrendRail" />
              </h2>
              <p>
                <T th="เข้าสู่ระบบด้วยรหัสผ่านที่เจ้าของให้" />
              </p>
            </div>

            {reset ? (
              <div className="login-alert login-alert-ok" role="status">
                <T th="ส่งลิงก์รีเซ็ตรหัสผ่านแล้ว ตรวจสอบอีเมลของคุณและเปิดบนอุปกรณ์นี้" />
              </div>
            ) : null}
            {error ? (
              <div className="login-alert login-alert-err" role="alert">
                <T th={error} />
              </div>
            ) : null}

            {user ? (
              <div className="login-alert login-alert-err" role="alert">
                <T th="บัญชีนี้ไม่มีสิทธิ์เข้าถึง ขอคำเชิญจากเจ้าของ" />
                <form action={signOut}>
                  <button className="btn btn-ghost" type="submit">
                    <T th="ออกจากระบบและเปลี่ยนบัญชี" />
                  </button>
                </form>
              </div>
            ) : null}

            <form action={signInWithPassword} className="login-form">
              <input type="hidden" name="next" value={target} />
              <label>
                <T th="อีเมล" />
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@email.com"
                  required
                />
              </label>
              <label htmlFor="login-password">
                <T th="รหัสผ่าน" />
                <PasswordInput id="login-password" />
              </label>
              <SubmitButton pendingTh="กำลังเข้าสู่ระบบ…">
                <T th="เข้าสู่ระบบด้วยรหัสผ่าน" />
              </SubmitButton>
            </form>

            {googleEnabled ? (
              <>
                <div className="login-divider">
                  <span>
                    <T th="หรือ" />
                  </span>
                </div>
                <form action={signInWithGoogle} className="login-form">
                  <input type="hidden" name="next" value={target} />
                  <SubmitButton className="google-signin-btn" pendingTh="กำลังเชื่อมต่อ Google…">
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path
                        fill="#4285F4"
                        d="M21.35 12.2c0-.7-.06-1.37-.18-2.02H12v3.82h5.24a4.48 4.48 0 0 1-1.94 2.94v2.45h3.14c1.84-1.7 2.91-4.2 2.91-7.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 21.6c2.62 0 4.82-.87 6.43-2.35l-3.14-2.45c-.87.58-1.98.93-3.29.93-2.53 0-4.67-1.71-5.44-4.01H3.32v2.52A9.72 9.72 0 0 0 12 21.6z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M6.56 13.72a5.84 5.84 0 0 1 0-3.44V7.76H3.32a9.72 9.72 0 0 0 0 8.48l3.24-2.52z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 6.27c1.42 0 2.7.49 3.71 1.45l2.78-2.78A9.3 9.3 0 0 0 12 2.4a9.72 9.72 0 0 0-8.68 5.36l3.24 2.52C7.33 7.98 9.47 6.27 12 6.27z"
                      />
                    </svg>
                    <T th="ดำเนินการต่อด้วย Google" />
                  </SubmitButton>
                </form>
              </>
            ) : (
              <p className="login-provider-note">
                <T th="การเข้าสู่ระบบด้วย Google ไม่พร้อมใช้งาน ใช้รหัสผ่านแทน" />
              </p>
            )}

            <details className="login-reset">
              <summary>
                <T th="ลืมรหัสผ่าน?" />
              </summary>
              <form action={requestPasswordReset} className="login-form">
                <label>
                  <T th="อีเมล" />
                  <input name="email" type="email" autoComplete="email" required />
                </label>
                <SubmitButton className="btn btn-ghost" pendingTh="กำลังส่งลิงก์…">
                  <T th="ส่งลิงก์รีเซ็ตรหัสผ่าน" />
                </SubmitButton>
              </form>
            </details>

            <p className="chart-note">
              <T th="ใหม่ที่นี่? ขอคำเชิญจากเจ้าของ" />
            </p>

            <div className="login-demo">
              <span className="login-demo-label">
                <T th="ยังไม่พร้อมเข้าสู่ระบบ?" />
              </span>
              <Link className="login-demo-link" href={mockupUrl}>
                <T th="ดู mockup" /> <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="login-foot-links">
              <Link className="login-back" href="/privacy">
                <T th="ความเป็นส่วนตัวและคุกกี้" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
