import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ItemRows } from "@/components/live/item-rows";
import { SourceMix } from "@/components/live/source-mix";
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
  const now = Date.now();
  const saved = ads
    .map((item) => Date.parse(item.created_at || ""))
    .filter((value) => Number.isFinite(value) && value <= now);
  const latest = saved.length ? Math.max(...saved) : null;
  const elapsedMs = latest === null ? null : now - latest;
  const ageLabel =
    elapsedMs === null
      ? tr(lang, "ไม่มีข้อมูลเวลา")
      : elapsedMs < 3_600_000
        ? trTemplate(lang, "{minutes} นาทีที่แล้ว", {
            minutes: String(Math.floor(elapsedMs / 60_000)),
          })
        : elapsedMs < 86_400_000
          ? trTemplate(lang, "{hours} ชม.ก่อน", {
              hours: String(Math.floor(elapsedMs / 3_600_000)),
            })
          : trTemplate(lang, "{days} วันก่อน", {
              days: String(Math.floor(elapsedMs / 86_400_000)),
            });
  const stale = elapsedMs !== null && elapsedMs > 172_800_000;
  const number = new Intl.NumberFormat(lang);
  const partialChannels = [
    { label: "FB Ads", shown: fb.items.length, saved: fb.total },
    { label: "TikTok Ads", shown: tt.items.length, saved: tt.total },
  ].filter((channel) => channel.saved > channel.shown);

  return (
    <section className="page active" id="page-ads">
      <h2 className="visually-hidden">
        <T th="โฆษณา" />
      </h2>
      <SourceMix
        title={lang === "th" ? "โฆษณาแยกตามช่องทาง" : "Ads by channel"}
        counts={[
          ["fbads", fb.total],
          ["ttads", tt.total],
        ]}
        lang={lang}
        sourceHref={(source) => `/live/items?source=${source}`}
        compare
      />
      <section className="ad-evidence" aria-labelledby="ad-evidence-title">
        <h3 id="ad-evidence-title">{tr(lang, "โฆษณาที่เก็บไว้")}</h3>
        {total ? (
          <div className={`ad-note${stale ? " stale" : ""}`}>
            <div>
              <strong>
                <T th={stale ? "ข้อมูลโฆษณาอาจเก่า" : "โฆษณาเก็บแบบค้นหาด้วยตนเอง"} />
              </strong>
              <span>
                {lang === "th" ? "บันทึกล่าสุดในรายการที่แสดง" : "Last saved in this list"} {ageLabel}
              </span>
              {partialChannels.map((channel) => (
                <span key={channel.label}>
                  {lang === "th"
                    ? `${channel.label}: แสดง ${number.format(channel.shown)} จาก ${number.format(channel.saved)} รายการที่บันทึกไว้`
                    : `${channel.label}: Showing ${number.format(channel.shown)} of ${number.format(channel.saved)} saved items`}
                </span>
              ))}
            </div>
            <p>
              <T th="โฆษณาจะอัปเดตเมื่อกดค้นหาด้วยตนเองจากหน้าภาพรวม (เลือก FB Ads หรือ TikTok Ads)" />
            </p>
          </div>
        ) : null}
        {total ? (
          <div className="tbl-scroll">
            <ItemRows items={ads} lang={lang} />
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
      </section>
    </section>
  );
}
