export default function RetiredPage() {
  return (
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>ลิงก์สรุปแบบเดิมปิดให้บริการแล้ว</h1>
        <p className="client-empty">
          หน้า public summary เดิมบน <code>trendrail-live.vercel.app</code> ถูกปิดแล้ว —
          ลิงก์สรุปสำหรับลูกค้าตอนนี้เป็น <b>ลิงก์เฉพาะราย</b> ที่เจ้าของ workspace สร้างจาก
          TrendRail prod
        </p>
        <p className="client-empty">
          <b>ถ้าคุณเป็นเจ้าของ workspace:</b> เข้า{" "}
          <a href="https://trendrail.vercel.app/live/settings">
            trendrail.vercel.app/live/settings
          </a>{" "}
          → หัวข้อ <b>Client share links</b> → เลือกคีย์เวิร์ด/อายุลิงก์/เปิด-ปิด CSV →
          คัดลอกลิงก์ <code>/share/...</code> ส่งให้ลูกค้า (revoke ได้ทุกเมื่อ)
        </p>
        <p className="client-empty">
          <b>ถ้าคุณเป็นลูกค้า:</b> กรุณาขอลิงก์ใหม่จากเจ้าของ workspace —
          ลิงก์เก่าไม่สามารถเปิดได้แล้ว
        </p>
        <p className="client-empty">
          <a href="https://trendrail.vercel.app">เปิด TrendRail prod</a>
        </p>
      </div>
    </main>
  );
}
