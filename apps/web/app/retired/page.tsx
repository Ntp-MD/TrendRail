import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export async function generateMetadata() {
  const lang = await getLang();
  return {
    title: `TrendRail — ${tr(lang, "หน้า public summary แบบเดิมปิดให้บริการแล้ว")}`,
    robots: { index: false, follow: false },
  };
}

export default async function RetiredPage() {
  const lang = await getLang();
  return (
    <main className="notice-shell">
      <Link className="notice-brand" href="https://trendrail.vercel.app">
        <BrandLogo />
      </Link>
      <section className="card notice-card">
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
              <path d="M3 5h18v4H3z" />
              <path d="M5 9v10h14V9" />
              <path d="M9 13h6" />
            </svg>
          </span>
          <span className="notice-eyebrow">TrendRail live</span>
          <h1 className="notice-title">{tr(lang, "หน้า public summary แบบเดิมปิดให้บริการแล้ว")}</h1>
        </header>
        <p className="notice-copy">
          {tr(
            lang,
            "ลิงก์สรุปสำหรับลูกค้าตอนนี้เป็นลิงก์เฉพาะรายจาก workspace ใน TrendRail prod — สร้างได้ที่",
          )}{" "}
          <b>Settings → Client share links</b>{" "}
          {tr(
            lang,
            "โดยเลือกคีย์เวิร์ด กำหนดอายุ 3–30 วัน เปิด/ปิดการดาวน์โหลด CSV และยกเลิกได้ทุกเมื่อ",
          )}
        </p>
        <p className="notice-copy">
          {tr(
            lang,
            "ถ้าคุณเป็นลูกค้า กรุณาขอลิงก์ใหม่จากเจ้าของ workspace — ลิงก์เดิมใช้เปิดไม่ได้แล้ว",
          )}
        </p>
        <div className="notice-actions">
          <a className="btn btn-primary" href="https://trendrail.vercel.app">
            {tr(lang, "เปิด TrendRail")}
          </a>
          <a className="btn btn-ghost" href="https://trendrail.vercel.app/live/settings">
            {tr(lang, "ไปที่ Settings")}
          </a>
        </div>
      </section>
    </main>
  );
}
