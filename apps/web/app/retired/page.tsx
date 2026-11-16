import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";

export const metadata = {
  title: "TrendRail — หน้า Live เดิมปิดให้บริการแล้ว",
  robots: { index: false, follow: false },
};

export default function RetiredPage() {
  return (
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <main className="notice-shell">
        <Link className="notice-brand" href="https://trendrail.vercel.app">
          <BrandLogo />
        </Link>
        <section className="card notice-card">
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
          <h1 className="notice-title">หน้า public summary แบบเดิมปิดให้บริการแล้ว</h1>
          <p className="notice-copy">
            ลิงก์สรุปสำหรับลูกค้าตอนนี้เป็นลิงก์เฉพาะรายจาก workspace ใน TrendRail prod — สร้างได้ที่{" "}
            <b>Settings → Client share links</b> โดยเลือกคีย์เวิร์ด กำหนดอายุ 3–30 วัน เปิด/ปิดการ ดาวน์โหลด
            CSV และยกเลิกได้ทุกเมื่อ
          </p>
          <p className="notice-copy">
            ถ้าคุณเป็นลูกค้า กรุณาขอลิงก์ใหม่จากเจ้าของ workspace — ลิงก์เดิมใช้เปิดไม่ได้แล้ว
          </p>
          <div className="notice-actions">
            <a className="btn btn-primary" href="https://trendrail.vercel.app">
              เปิด TrendRail
            </a>
            <a className="btn btn-ghost" href="https://trendrail.vercel.app/live/settings">
              ไปที่ Settings
            </a>
          </div>
        </section>
      </main>
    </>
  );
}
