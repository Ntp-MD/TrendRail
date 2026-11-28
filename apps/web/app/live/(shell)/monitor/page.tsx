import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { PriceMonitorPreview } from "@/components/live/price-monitor-preview";
import { MOCK_PRICE_MONITOR } from "@/lib/mock/previews";
import { appVariant } from "@/lib/variant";

export const dynamic = "force-dynamic";

export default function MonitorPage() {
  if (appVariant() === "mockup") {
    return (
      <section className="page active" id="page-monitor">
        <PriceMonitorPreview data={MOCK_PRICE_MONITOR} />
      </section>
    );
  }

  return (
    <section className="page active" id="page-monitor">
      <h2>
        <T th="ติดตามราคา" />
      </h2>
      <div className="card">
        <p className="notice">
          <T th="ระบบติดตามราคาแบบโฮสต์เองยังไม่เปิดใช้งานในพื้นที่ทำงานนี้" />
        </p>
        <p className="chart-note chart-note-wrap">
          <T th="คุณยังใช้การค้นหาด้วยตนเองจากหน้าภาพรวมและดูงานในคิวได้ตามปกติ" />
        </p>
        <div className="action-row">
          <Link className="btn btn-primary btn-sm" href="/live">
            <T th="กลับไปหน้าภาพรวม" />
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/live/settings?section=jobs">
            <T th="ดูคิวงาน" />
          </Link>
        </div>
      </div>
    </section>
  );
}
