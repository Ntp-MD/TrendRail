import Link from "next/link";

export const metadata = {
  title: "TrendRail — สร้าง account สำเร็จ",
  robots: { index: false, follow: false },
};

export default function WelcomePage() {
  return (
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>สร้าง account สำเร็จ</h1>
        <p className="client-empty">
          account ของคุณถูกสร้างแล้ว — ขั้นต่อไปคือให้เจ้าของ workspace ส่งลิงก์เชิญเข้าร่วม
          (ลิงก์จะผูกกับอีเมลนี้และใช้ได้ครั้งเดียว)
        </p>
        <p className="client-empty">
          เมื่อได้รับลิงก์แล้ว เปิดลิงก์นั้นขณะ login อยู่ ระบบจะพาเข้า workspace ให้ทันที
        </p>
        <p className="client-empty">
          <Link href="/live">ไปหน้าแอป</Link> · <Link href="/login?password=1">หน้า login</Link>
        </p>
      </div>
    </main>
  );
}
