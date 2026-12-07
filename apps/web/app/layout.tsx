import "./globals.css";

import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";

import { CookieNotice } from "@/components/cookie-notice";
import { I18nProvider } from "@/components/i18n/language-provider";
import { RailChat } from "@/components/rail/rail-chat";
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE } from "@/lib/cookie-notice";
import { getLang } from "@/lib/i18n-server";
import { THEME_COOKIE } from "@/lib/theme";
import { appVariant } from "@/lib/variant";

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
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAFAFA" },
    { media: "(prefers-color-scheme: dark)", color: "#09090B" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const variant = appVariant();
  const cookieStore = await cookies();
  const noticeVisible = cookieStore.get(COOKIE_NOTICE_COOKIE)?.value !== COOKIE_NOTICE_VALUE;
  return (
    <html
      lang={lang}
      data-theme={cookieStore.get(THEME_COOKIE)?.value === "dark" ? "dark" : "light"}
      className={cookieStore.get(THEME_COOKIE)?.value === "dark" ? "dark" : undefined}
    >
      <body>
        {/* Shared base styles live in the root layout so client-side navigation never
            unmounts them. Route-local <link> tags are removed and re-added by React during
            navigation, leaving a frame with browser-default body margin and no flex rules —
            a full-page layout shift when moving between routes with different link sets. */}
        <link rel="stylesheet" href="/assets/css/variables.css" />
        <link rel="stylesheet" href="/assets/css/base.css" />
        <link rel="stylesheet" href="/assets/css/component.css" />
        <link rel="stylesheet" href="/assets/css/layout.css" />
        <link rel="stylesheet" href="/assets/css/scoped.css" />
        <I18nProvider lang={lang}>
          {children}
          <CookieNotice initialVisible={noticeVisible} />
          <RailChat variant={variant} />
        </I18nProvider>
      </body>
    </html>
  );
}
