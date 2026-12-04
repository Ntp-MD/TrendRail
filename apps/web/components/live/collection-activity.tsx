import Link from "next/link";
import type { Summary } from "@/lib/data/live";
import type { Lang } from "@/lib/i18n";

const DAY = 86_400_000;
const BANGKOK_OFFSET = 7 * 3_600_000;
const DAYS_SHOWN = 12;

export function CollectionActivity({
  data,
  lang,
  itemsHref,
}: {
  data: Summary;
  lang: Lang;
  itemsHref: string;
}) {
  const th = lang === "th";
  const counts = new Map<number, number>();
  let lastDay = -Infinity;
  for (const item of data.items) {
    const timestamp = Date.parse(item.created_at ?? "");
    if (!Number.isFinite(timestamp)) continue;
    const day = Math.floor((timestamp + BANGKOK_OFFSET) / DAY);
    counts.set(day, (counts.get(day) ?? 0) + 1);
    lastDay = Math.max(lastDay, day);
  }
  const date = new Intl.DateTimeFormat(th ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const days = counts.size
    ? Array.from({ length: DAYS_SHOWN }, (_, index) => {
        const day = lastDay - DAYS_SHOWN + 1 + index;
        return { label: date.format(day * DAY), count: counts.get(day) ?? 0 };
      })
    : [];
  const peak = Math.max(0, ...days.map((day) => day.count));
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const active = days.filter((day) => day.count > 0).length;
  const number = new Intl.NumberFormat(lang);
  return (
    <section className="collection-activity card" aria-labelledby="collection-activity-title">
      <header className="activity-heading">
        <h2 id="collection-activity-title">{th ? "กิจกรรมการเก็บข้อมูล" : "Collection activity"}</h2>
        <Link className="btn btn-ghost btn-sm" href={itemsHref}>
          {th ? "เปิดรายการ" : "Open items"}
        </Link>
      </header>
      {days.length ? (
        <>
          <p className="activity-period">
            {days[0].label} – {days[days.length - 1].label}
            {data.sampled &&
              ` · ${th ? "จากตัวอย่าง" : "Sample of"} ${number.format(data.sampleSize)}`}
          </p>
          <dl className="activity-stats">
            {[
              [th ? "รายการที่เก็บ" : "Items collected", total],
              [th ? "สูงสุดต่อวัน" : "Peak in one day", peak],
              [th ? "วันที่มีข้อมูล" : "Active days", active],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{number.format(Number(value))}</dd>
              </div>
            ))}
          </dl>
          <ol
            className="activity-chart"
            aria-label={th ? "รายการที่เก็บในแต่ละวัน" : "Items collected each day"}
          >
            {days.map(({ label, count }) => (
              <li key={label} title={`${label} · ${number.format(count)}`}>
                <span className="activity-column" aria-hidden="true">
                  <i style={{ height: `${(count / peak) * 100}%` }} />
                </span>
                <span className="activity-day">{label}</span>
                <span className="visually-hidden">{number.format(count)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="activity-period">
          {th ? "ยังไม่มีรายการที่ระบุวันที่เก็บในขอบเขตนี้" : "No dated items in this selection."}
        </p>
      )}
    </section>
  );
}
