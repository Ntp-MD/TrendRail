import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ItemRows } from "@/components/live/item-rows";
import { queryItems } from "@/lib/data/items-query";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function AdsPage() {
  const lang = await getLang();
  const [fb, tt] = await Promise.all([
    queryItems({ source: "fbads", pageSize: 100 }),
    queryItems({ source: "ttads", pageSize: 100 }),
  ]);
  const total = fb.total + tt.total;
  const ads = [...fb.items, ...tt.items];
  const saved = ads
    .map((item) => Date.parse(item.created_at || ""))
    .filter((value) => Number.isFinite(value));
  const latest = saved.length ? Math.max(...saved) : 0;
  const ageHours = latest ? Math.max(0, Math.round((Date.now() - latest) / 3_600_000)) : null;
  const ageLabel =
    ageHours === null
      ? tr(lang, "ไม่มีข้อมูลเวลา")
      : ageHours < 24
        ? trTemplate(lang, "{hours} ชม.ก่อน", { hours: String(ageHours) })
        : trTemplate(lang, "{days} วันก่อน", { days: String(Math.round(ageHours / 24)) });
  const stale = ageHours !== null && ageHours > 48;

  return (
    <section className="page active" id="page-ads">
      <h2 className="visually-hidden">
        <T th="โฆษณา" />
      </h2>
      <div className="card table-panel">
        <header className="library-toolbar card-head">
          <h3>
            <T th="โฆษณาที่เก็บไว้" /> ({total.toLocaleString("en-US")})
          </h3>
          <dl className="source-counts">
            <div><dt>FB Ads</dt><dd>{fb.total}</dd></div>
            <div><dt>TikTok Ads</dt><dd>{tt.total}</dd></div>
          </dl>
        </header>
        {total ? (
          <p className={`ad-note${stale ? " stale" : ""}`}>
            <b>
              <T th={stale ? "ข้อมูลโฆษณาอาจเก่า" : "โฆษณาเก็บแบบค้นหาด้วยตนเอง"} />
            </b>
            {" · "}
            <T th="บันทึกล่าสุด" /> {ageLabel} —{" "}
            <T th="โฆษณาจะอัปเดตเมื่อกดค้นหาด้วยตนเองจากหน้าภาพรวม (เลือก FB Ads หรือ TikTok Ads)" />
          </p>
        ) : null}
        {total ? (
          <div className="tbl-scroll">
            <ItemRows items={[...fb.items, ...tt.items]} lang={lang} />
          </div>
        ) : (
          <div className="empty ads-empty">
            <T th="ยังไม่มีโฆษณาที่เก็บไว้" />
            <span className="chart-note">
              <T th="ไปที่หน้าภาพรวมแล้วเลือก FB Ads หรือ TikTok Ads ในช่องค้นหา เพื่อเก็บแคมเปญแรกของคุณ" />
            </span>
            <Link className="btn btn-ghost btn-sm" href="/live#search-now">
              {tr(lang, "ไปที่ช่องค้นหา")}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
