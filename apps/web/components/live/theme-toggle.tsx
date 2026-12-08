"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/language-provider";
import { THEME_COOKIE } from "@/lib/theme";

/** Chronicle-style topbar Light/Dark theme icon toggle button. */
export function ThemeToggle({ initiallyDark }: { initiallyDark: boolean }) {
  const [dark, setDark] = useState(initiallyDark);
  const t = useT();

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    document.documentElement.classList.toggle("dark", next);
    try {
      // biome-ignore lint/suspicious/noDocumentCookie: client-written cookie lets the server shell render the saved theme on the next request
      document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax`;
    } catch {
      // The current page still reflects the choice when persistence is unavailable.
    }
  }

  const label = dark ? t("สลับเป็นโหมดสว่าง") : t("สลับเป็นโหมดมืด");

  return (
    <button
      className="icon-btn theme-toggle-btn"
      type="button"
      aria-pressed={dark}
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      <span className={dark ? "icon-swap is-swapped" : "icon-swap"} aria-hidden="true">
        <svg
          className="icon-swap-a"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
        <svg
          className="icon-swap-b"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      </span>
    </button>
  );
}
