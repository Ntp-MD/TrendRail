export default function RetiredPage() {
  return (
    <main className="client-shell">
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/summary.css" />
      <div className="client-card">
        <h1>TrendRail — ลิงก์นี้ย้ายแล้ว</h1>
        <p className="client-empty">
          หน้าสรุปแบบ public เดิมปิดให้บริการแล้ว — ลูกค้าจะได้รับลิงก์แชร์เฉพาะจากเจ้าของ workspace
          ซึ่งกำหนดอายุและยกเลิกได้ทุกเมื่อ
        </p>
      </div>
    </main>
  );
}
