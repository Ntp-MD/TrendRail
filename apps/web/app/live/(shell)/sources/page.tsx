import { T } from "@/components/i18n/language-provider";
import { SourceIcon } from "@/components/live/source-icon";
import { getCollectorStats, getSourceStatus, KNOWN_SOURCES } from "@/lib/data/items-query";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { type SourceHealthState, sourceHealth } from "@/lib/data/source-health";
import { SOURCE_ROADMAP } from "@/lib/data/sources";
import { isWritable } from "@/lib/variant";

export const dynamic = "force-dynamic";

/** Compact "when" so the status line stays one short phrase. */
function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ชม.`;
  return `${Math.round(hours / 24)} วัน`;
}

const OWNER_LABEL: Record<SourceHealthState, string> = {
  ok: "ปกติ",
  empty: "ว่าง",
  rate_limited: "จำกัดการเรียก",
  blocked: "ถูกบล็อก",
  parsing: "ข้อมูลผิดรูปแบบ",
  error: "ผิดพลาด",
  not_run: "ยังไม่เก็บข้อมูล",
};

const PUBLIC_LABEL: Record<SourceHealthState, string> = {
  ok: "พร้อมใช้งาน",
  empty: "ไม่มีรายการใหม่",
  rate_limited: "ไม่พร้อมชั่วคราว",
  blocked: "ไม่พร้อมชั่วคราว",
  parsing: "ต้องตรวจสอบ",
  error: "ต้องตรวจสอบ",
  not_run: "ยังไม่เก็บข้อมูล",
};

const PUBLIC_DETAIL: Record<SourceHealthState, string> = {
  ok: "เก็บข้อมูลล่าสุดแล้ว",
  empty: "รอบล่าสุดไม่มีรายการใหม่",
  rate_limited: "แหล่งข่าวไม่พร้อมใช้งานชั่วคราว",
  blocked: "แหล่งข่าวไม่พร้อมใช้งานชั่วคราว",
  parsing: "ต้องตรวจสอบแหล่งข่าวนี้",
  error: "ต้องตรวจสอบแหล่งข่าวนี้",
  not_run: "ยังไม่มีข้อมูลจากแหล่งนี้",
};

/** Owner-facing detail in plain Thai; raw provider errors stay in the tooltip. */
const OWNER_DETAIL: Record<SourceHealthState, string> = {
  ok: "รอบล่าสุดเก็บข้อมูลสำเร็จ",
  empty: "รอบล่าสุดไม่มีรายการใหม่",
  rate_limited: "แหล่งข่าวจำกัดการเรียกชั่วคราว",
  blocked: "แหล่งข่าวบล็อกการเข้าถึง",
  parsing: "ข้อมูลจากแหล่งข่าวผิดรูปแบบ",
  error: "เก็บข้อมูลไม่สำเร็จ",
  not_run: "",
};

const REASON_LABEL: Record<string, string> = {
  malformed: "รูปแบบไม่ถูกต้อง",
  bad_url: "ลิงก์ไม่ถูกต้อง",
  unsupported_language: "ภาษาไม่รองรับ",
  spam: "สแปม",
  out_of_window: "เก่าเกินช่วงเวลา",
  metric_invalid: "ตัวเลขไม่ถูกต้อง",
};

function reasonLabel(reason: string): string {
  return REASON_LABEL[reason] ?? "เหตุผลอื่น";
}

export default async function SourcesPage() {
  const writable = isWritable();
  const [summary, status, stats] = await Promise.all([
    getSummary(),
    getSourceStatus(),
    getCollectorStats(),
  ]);
  const configured = Array.from(
    new Set([...KNOWN_SOURCES, "gdelt", ...Object.keys(summary.bySource), ...Object.keys(status)]),
  );
  const sources = configured.sort(
    (a, b) => (summary.bySource[b] ?? 0) - (summary.bySource[a] ?? 0) || a.localeCompare(b),
  );

  return (
    <section className="page active" id="page-sources">
      <h2 className="visually-hidden">แหล่งข่าว</h2>
      <div className="src-grid">
        {sources.map((source) => {
          const count = summary.bySource[source] ?? 0;
          const last = status[source];
          const health = sourceHealth(last);
          const stat = stats[source];
          const reasons = stat ? Object.entries(stat.byReason) : [];
          const earlierOnly = !last && count > 0;
          const label = earlierOnly
            ? writable
              ? "ไม่มีรอบใหม่"
              : "มีรายการจากรอบก่อน"
            : writable
              ? OWNER_LABEL[health.state]
              : PUBLIC_LABEL[health.state];
          const detail = earlierOnly
            ? writable
              ? `มี ${count.toLocaleString("en-US")} รายการจากรอบก่อน`
              : "ยังไม่มีรอบเก็บข้อมูลใหม่"
            : writable
              ? OWNER_DETAIL[health.state]
              : PUBLIC_DETAIL[health.state];
          const rawError = !earlierOnly && health.state !== "ok" ? health.detail : "";
          return (
            <div className={`card src-card src-${health.state}`} key={source}>
              <div className="card-head">
                <h3>
                  <SourceIcon source={source} size={20} />
                  {sourceLabel(source)}
                </h3>
                <span className="badge-n">{count}</span>
              </div>
              <p className="src-detail src-status" title={rawError || undefined}>
                <b>
                  {label}
                  {writable && health.stale ? " · ข้อมูลเก่า" : ""}
                </b>
                {detail ? (
                  <>
                    {" · "}
                    {detail}
                  </>
                ) : null}
                {last ? (
                  <>
                    {" · "}
                    {writable ? "ตรวจล่าสุด" : "อัปเดต"} {relativeTime(last.at)}ที่แล้ว
                  </>
                ) : null}
              </p>
              {writable && stat ? (
                <p
                  className="src-detail"
                  title="ตัวเลขรวมจากการเก็บล่าสุด แยกตาม keyword และนับซ้ำได้ถ้าอยู่หลาย scope"
                >
                  รอบล่าสุด · รับ {stat.accepted.toLocaleString("en-US")} · ปัด{" "}
                  {stat.rejected.toLocaleString("en-US")}
                  {reasons.length
                    ? ` (${reasons
                        .slice(0, 2)
                        .map(
                          ([reason, amount]) =>
                            `${reasonLabel(reason)} ${amount.toLocaleString("en-US")}`,
                        )
                        .join(", ")}${reasons.length > 2 ? ` +${reasons.length - 2}` : ""})`
                    : ""}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <details className="card" style={{ marginTop: 12 }}>
        <summary className="btn btn-ghost">
          <T th="แหล่งข่าวที่วางแผนไว้" /> ({SOURCE_ROADMAP.length})
        </summary>
        <p className="src-detail">
          <T th="รายการนี้คือรายชื่อที่เคยประเมินไว้ ไม่ได้แปลว่าเปิดใช้งานแล้ว — ใช้ดูว่าช่องทางไหนต่อ pipeline ได้" />
        </p>
        <div className="tbl-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Wiring</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_ROADMAP.map((source) => (
                <tr key={source.id}>
                  <td>
                    <span className={`roadmap-dot roadmap-${source.status}`} aria-hidden="true" />
                    {source.name}
                  </td>
                  <td>{source.status}</td>
                  <td>{source.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
