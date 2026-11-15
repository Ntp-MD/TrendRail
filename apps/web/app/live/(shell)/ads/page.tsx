import { T } from "@/components/i18n/language-provider";
import { ItemRows } from "@/components/live/item-rows";
import { queryItems } from "@/lib/data/items-query";

export const dynamic = "force-dynamic";

export default async function AdsPage() {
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
      ? "ไม่มีข้อมูลเวลา"
      : ageHours < 24
        ? `${ageHours} ชม.ก่อน`
        : `${Math.round(ageHours / 24)} วันก่อน`;
  const stale = ageHours !== null && ageHours > 48;

  return (
    <section className="page active" id="page-ads">
      <h2 className="visually-hidden">
        <T th="โฆษณา" />
      </h2>
      <div className="card">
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
            <b>{stale ? "ข้อมูลโฆษณาอาจเก่า" : "โฆษณาเก็บแบบ manual"}</b>
            {" · "}
            บันทึกล่าสุด {ageLabel} — ปิดการเก็บอัตโนมัติแล้ว ให้กด Search Now บน prod (FB Ads / TikTok Ads)
            เพื่ออัปเดต ส่วนโหมด live เป็นอ่านอย่างเดียว
          </p>
        ) : null}
        {stale ? (
          <details className="ads-gate">
            <summary>ดูข้อมูลโฆษณาเก่า {total.toLocaleString("en-US")} รายการ</summary>
            <div className="tbl-scroll" style={{ marginTop: 10 }}>
              <ItemRows items={[...fb.items, ...tt.items]} />
            </div>
          </details>
        ) : (
          <div className="tbl-scroll">
            {total ? (
              <ItemRows items={[...fb.items, ...tt.items]} />
            ) : (
              <div className="empty">ยังไม่มีโฆษณาที่เก็บไว้</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
