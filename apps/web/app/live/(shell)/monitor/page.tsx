import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { PriceMonitorPreview } from "@/components/live/price-monitor-preview";
import { getCounts } from "@/lib/data/counts";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { MOCK_PRICE_MONITOR } from "@/lib/mock/previews";
import { appVariant } from "@/lib/variant";

export const dynamic = "force-dynamic";

export default async function MonitorPage() {
  if (appVariant() === "mockup") {
    return (
      <section className="page active" id="page-monitor">
        <PriceMonitorPreview data={MOCK_PRICE_MONITOR} />
      </section>
    );
  }

  const [lang, counts] = await Promise.all([getLang(), getCounts()]);
  const cards = [
    { label: "รายการที่ใช้งานอยู่", value: counts.items, href: "/live/items" },
    { label: "คลังเก็บ", value: counts.archive, href: "/live/archive" },
    { label: "โฆษณา", value: counts.ads, href: "/live/ads" },
    { label: "แหล่งข่าว", value: counts.sources, href: "/live/sources" },
  ];
  return (
    <section className="page active" id="page-monitor">
      <div className="card">
        <div className="card-head">
          <h2>
            <T th="ติดตามราคา" />
          </h2>
          <span className="pill pill-gray">
            <T th="ยังไม่เปิดใช้งาน" />
          </span>
        </div>
        <div className="metric-grid">
          {cards.map(({ label, value, href }) => (
            <Link className="m metric-link" key={href} href={href}>
              <span>
                {tr(lang, label)} <i aria-hidden="true">↗</i>
              </span>
              <b>{value.toLocaleString(lang)}</b>
            </Link>
          ))}
        </div>
        <p className="notice">
          <T th="ระบบติดตามราคาแบบโฮสต์เองยังไม่เปิดใช้งานในพื้นที่ทำงานนี้" />
        </p>
        <p className="chart-note chart-note-wrap">
          <T th="คุณยังใช้การค้นหาด้วยตนเองจากหน้าภาพรวมและดูงานในคิวได้ตามปกติ" />
        </p>
        <div className="action-row">
          <Link className="btn btn-primary" href="/live">
            <T th="กลับไปหน้าภาพรวม" />
          </Link>
          <Link className="btn btn-ghost" href="/live/settings?section=jobs">
            <T th="ดูคิวงาน" />
          </Link>
        </div>
      </div>
    </section>
  );
}
