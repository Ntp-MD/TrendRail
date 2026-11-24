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
      <link rel="stylesheet" href="/assets/css/layout-ads.css" />
      <h2 className="visually-hidden">
        <T th="โฆษณา" />
      </h2>
      <div className="card table-panel">
        <div className="card-head">
          <h3>
            <T th="โฆษณาที่เก็บไว้" /> ({total.toLocaleString("en-US")})
          </h3>
          <span className="chart-note">
            FB Ads {fb.total} · TikTok Ads {tt.total}
          </span>
        </div>
        {total ? (
          <p className={`ad-note${stale ? " stale" : ""}`}>
            <b>
              <T th={stale ? "ข้อมูลโฆษณาอาจเก่า" : "โฆษณาเก็บแบบ manual"} />
            </b>
            {" · "}
            <T th="บันทึกล่าสุด" /> {ageLabel} —{" "}
            <T th="ปิดการเก็บอัตโนมัติแล้ว ให้กด Search Now บน prod (FB Ads / TikTok Ads) เพื่ออัปเดต ส่วนโหมด live เป็นอ่านอย่างเดียว" />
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
              <T th="กด Search Now บน prod เลือก FB Ads / TikTok Ads เพื่อเก็บแคมเปญแรกของคุณ" />
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
