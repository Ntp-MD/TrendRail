"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { useLang } from "@/components/i18n/language-provider";

const COPY = {
  en: {
    title: "The live workspace ran into a problem",
    body: "Sorry, this view could not load its live data. Try again, or return to the dashboard.",
    retry: "Try again",
    fallback: "Back to dashboard",
  },
  th: {
    title: "พื้นที่ทำงานแบบเรียลไทม์เกิดข้อผิดพลาด",
    body: "ขออภัย ระบบไม่สามารถแสดงข้อมูลสดของหน้านี้ได้ ลองอีกครั้งหรือกลับไปที่แดชบอร์ด",
    retry: "ลองอีกครั้ง",
    fallback: "กลับไปที่แดชบอร์ด",
  },
};

export default function LiveError({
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
      <section className="notice-document" aria-labelledby="live-error-title">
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
          <h1 className="notice-title" id="live-error-title">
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
