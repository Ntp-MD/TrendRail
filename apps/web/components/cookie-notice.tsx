"use client";

import Link from "next/link";
import { useState } from "react";
import { acknowledgeCookieNotice } from "@/app/cookie-notice-actions";
import { useT } from "@/components/i18n/language-provider";
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE } from "@/lib/cookie-notice";

/**
 * `initialVisible` comes from a server-readable cookie so the notice is in the first
 * paint. Reading localStorage in an effect used to mount it after layout and shift
 * the page (a measured CLS source on /login).
 */
export function CookieNotice({ initialVisible = false }: { initialVisible?: boolean }) {
  const t = useT();
  const [visible, setVisible] = useState(initialVisible);

  if (!visible) return null;

  function acknowledge() {
    setVisible(false);
    try {
      const expires = Date.now() + 1000 * 60 * 60 * 24 * 365;
      const cookieStore = (
        window as Window & {
          cookieStore?: {
            set: (options: {
              name: string;
              value: string;
              path: string;
              expires: number;
              sameSite: "lax";
            }) => Promise<void>;
          };
        }
      ).cookieStore;
      if (cookieStore?.set) {
        void cookieStore
          .set({
            name: COOKIE_NOTICE_COOKIE,
            value: COOKIE_NOTICE_VALUE,
            path: "/",
            expires,
            sameSite: "lax",
          })
          .catch(() => {});
      } else {
        const secure = window.location.protocol === "https:" ? "; secure" : "";
        // biome-ignore lint/suspicious/noDocumentCookie: fallback for browsers without Cookie Store API
        document.cookie = `${COOKIE_NOTICE_COOKIE}=${COOKIE_NOTICE_VALUE}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${secure}`;
      }
    } catch {
      // Fall back to server action and localStorage below if client cookies are unavailable.
    }
    try {
      localStorage.setItem(COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE);
    } catch {
      // The cookie persists acknowledgement if browser storage is unavailable.
    }
    void acknowledgeCookieNotice().catch(() => {
      // Client cookie already persisted dismissal; ignore server-action network errors.
    });
  }

  return (
    <section className="cookie-notice" aria-label={t("ประกาศการใช้คุกกี้")}>
      <div className="cookie-head">
        <span className="cookie-icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M20.8 12.6A9 9 0 1 1 11.4 3.2a3.6 3.6 0 0 0 4.5 4.5 3.6 3.6 0 0 0 4.9 4.9z" />
            <circle cx="9" cy="11" r="1" fill="currentColor" stroke="none" />
            <circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
            <circle cx="13.5" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <div>
          <p className="cookie-title">{t("คุกกี้ที่จำเป็น")}</p>
        </div>
      </div>
      <p className="cookie-copy">
        {t("เราใช้คุกกี้ที่จำเป็นเฉพาะการเข้าสู่ระบบและความปลอดภัย ไม่มีคุกกี้วิเคราะห์หรือโฆษณา")}
      </p>
      <div className="cookie-actions">
        <Link className="cookie-more" href="/privacy">
          {t("รายละเอียด")}
        </Link>
        <button className="btn btn-primary cookie-accept" type="button" onClick={acknowledge}>
          {t("ยอมรับ")}
        </button>
      </div>
    </section>
  );
}
