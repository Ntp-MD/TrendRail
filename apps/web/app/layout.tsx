import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";

import { CookieNotice } from "@/components/cookie-notice";
import { I18nProvider } from "@/components/i18n/language-provider";
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE } from "@/lib/cookie-notice";
import { getLang } from "@/lib/i18n-server";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

/**
 * Absolute base for canonical/OG URLs. Vercel exposes the deployed host automatically, so
 * the three variants each advertise their own domain; local dev falls back to localhost.
 */
function siteBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

const description =
  "แดชบอร์ดเทรนด์โซเชียล: YouTube, Google News, TikTok, FB Ads และ TikTok Ads ในที่เดียว";

export const metadata: Metadata = {
  metadataBase: new URL(siteBaseUrl()),
  title: "TrendRail — Social Intelligence",
  description,
  applicationName: "TrendRail",
  verification: { google: "Yc6fLFj26KAvrLdVLe6J5FT3S2zft6XD7R_NmzMx8bo" },
  openGraph: {
    title: "TrendRail — Social Intelligence",
    description,
    type: "website",
    siteName: "TrendRail",
    locale: "th_TH",
    // app/opengraph-image.png (1200×630) supplies the image itself.
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#171a26" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const cookieStore = await cookies();
  const noticeVisible = cookieStore.get(COOKIE_NOTICE_COOKIE)?.value !== COOKIE_NOTICE_VALUE;
  return (
    <html lang={lang} data-theme="light" suppressHydrationWarning>
      <body>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static theme bootstrap; must run before paint so a saved dark theme never flashes light, and applies on routes without the toggle */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <I18nProvider lang={lang}>
          {children}
          {/* The notice is client-rendered (localStorage decides visibility), so its stylesheet
              must ship with the document. Injecting it from the component paints the notice
              unstyled for a frame on refresh — a giant cookie icon at the bottom of the page. */}
          <link rel="stylesheet" href="/assets/css/cookie.css" />
          <CookieNotice initialVisible={noticeVisible} />
        </I18nProvider>
      </body>
    </html>
  );
}
