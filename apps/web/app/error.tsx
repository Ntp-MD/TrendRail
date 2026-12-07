"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { useLang } from "@/components/i18n/language-provider";

const COPY = {
  en: {
    title: "Something went wrong",
    body: "Sorry, this page could not be displayed. Try again, or open the dashboard to keep working.",
    retry: "Try again",
    fallback: "Open dashboard",
  },
  th: {
    title: "เกิดข้อผิดพลาด",
    body: "ขออภัย หน้านี้แสดงผลไม่สำเร็จ ลองอีกครั้งหรือเปิดแดชบอร์ดเพื่อใช้งานต่อ",
    retry: "ลองอีกครั้ง",
    fallback: "เปิดแดชบอร์ด",
  },
};

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const lang = useLang();
  const copy = COPY[lang];

  return (
    <main className="notice-shell">
      <Link className="notice-brand" href="/">
        <BrandLogo />
      </Link>
      <section className="notice-document" aria-labelledby="app-error-title">
        <span className="notice-code" aria-hidden="true">
          500
        </span>
        <header className="notice-heading">
          <span className="notice-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M12 3 2.5 20h19L12 3Z" />
              <path d="M12 9v5" />
              <path d="M12 17h.01" />
            </svg>
          </span>
          <h1 className="notice-title" id="app-error-title">
            {copy.title}
          </h1>
        </header>
        <p className="notice-copy">{copy.body}</p>
        <div className="notice-actions">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            {copy.retry}
          </button>
          <Link className="btn btn-ghost" href="/live">
            {copy.fallback}
          </Link>
        </div>
      </section>
    </main>
  );
}
