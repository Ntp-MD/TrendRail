import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { readCountsResult } from "@/lib/data/counts";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function MonitorPage() {
  const [lang, countsResult] = await Promise.all([getLang(), readCountsResult()]);
  // Only an ok read contributes numbers; otherwise the links keep the empty-value dash.
  const counts = countsResult.status === "ok" ? countsResult.value : null;
  const destinations = [
    { label: "รายการที่ใช้งานอยู่", value: counts?.items, href: "/live/items" },
    { label: "คลังเก็บ", value: counts?.archive, href: "/live/archive" },
    { label: "โฆษณา", value: counts?.ads, href: "/live/ads" },
    { label: "แหล่งข่าว", value: counts?.sources, href: "/live/sources" },
  ];
  return (
    <section className="page active" id="page-monitor">
      <div className="monitor-layout monitor-availability">
        <section className="monitor-status" aria-labelledby="monitor-status-heading">
          <h2 id="monitor-status-heading">
            <T th="ยังไม่เปิดใช้งาน" />
          </h2>
          <p>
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
        </section>
        <nav className="monitor-index" aria-labelledby="monitor-index-heading">
          <h2 id="monitor-index-heading">{lang === "th" ? "ข้อมูลในพื้นที่ทำงาน" : "Workspace data"}</h2>
          <ul>
            {destinations.map(({ label, value, href }) => (
              <li key={href}>
                <Link href={href}>
                  <span>{tr(lang, label)}</span>
                  <b>{value?.toLocaleString(lang) ?? "—"}</b>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
