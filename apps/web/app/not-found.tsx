import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { getLang } from "@/lib/i18n-server";

export async function generateMetadata() {
  const lang = await getLang();
  return {
    title: lang === "th" ? "ไม่พบหน้านี้ · TrendRail" : "Page not found · TrendRail",
  };
}

export default async function NotFound() {
  const lang = await getLang();
  const copy =
    lang === "th"
      ? {
          title: "ไม่พบหน้านี้",
          body: "ลิงก์นี้อาจเก่าหรือพิมพ์ผิด เปิดแดชบอร์ด หรือกลับไปที่หน้าแรกของเว็บไซต์",
          primary: "เปิดแดชบอร์ด",
          secondary: "ดูรายการทั้งหมด",
        }
      : {
          title: "This page doesn't exist",
          body: "The link may be old or mistyped. Open the dashboard, or head back to the public home page.",
          primary: "Open dashboard",
          secondary: "View all items",
        };

  return (
    <main className="notice-shell route-not-found">
      <Link className="notice-brand" href="/">
        <BrandLogo />
      </Link>
      <section className="notice-document" aria-labelledby="not-found-title">
        <span className="notice-code" aria-hidden="true">
          404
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
              <circle cx="12" cy="12" r="9" />
              <path d="m15.5 8.5-2 5-5 2 2-5z" />
            </svg>
          </span>
          <h1 className="notice-title" id="not-found-title">
            {copy.title}
          </h1>
        </header>
        <p className="notice-copy">{copy.body}</p>
        <div className="notice-actions">
          <Link className="btn btn-primary" href="/live">
            {copy.primary}
          </Link>
          <Link className="btn btn-ghost" href="/live/items">
            {copy.secondary}
          </Link>
        </div>
      </section>
    </main>
  );
}
