import { T } from "@/components/i18n/language-provider";
import { SourceIcon } from "@/components/live/source-icon";
import { getCollectorStats, getSourceStatus } from "@/lib/data/items-query";
import { getSummary } from "@/lib/data/live";
import { type SourceHealthState, sourceHealth } from "@/lib/data/source-health";
import { SOURCE_LABELS, SOURCE_ROADMAP } from "@/lib/data/sources";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";

export const dynamic = "force-dynamic";

/** Compact "when" so the status line stays one short phrase. */
function relativeTime(iso: string, lang: Lang): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes} ${tr(lang, "นาที")}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ${tr(lang, "ชม.")}`;
  return `${Math.round(hours / 24)} ${tr(lang, "วัน")}`;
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

function reasonLabel(reason: string, lang: Lang): string {
  return tr(lang, REASON_LABEL[reason] ?? "เหตุผลอื่น");
}

export default async function SourcesPage() {
  const writable = isWritable();
  const lang = await getLang();
  const [summary, status, stats] = await Promise.all([
    getSummary(),
    getSourceStatus(),
    getCollectorStats(),
  ]);

  // The roadmap is the canonical list: every source (wired or planned) gets a card, so the
  // page shows the whole pipeline at a glance instead of hiding planned ones in a table.
  const sources = SOURCE_ROADMAP.map((roadmap) => {
    const count = summary.bySource[roadmap.id] ?? 0;
    const last = status[roadmap.id];
    const stat = stats[roadmap.id];
    const wired = roadmap.status === "fetch" || roadmap.status === "collector";
    return {
      ...roadmap,
      count,
      last,
      stat,
      wired,
      health: sourceHealth(last),
      name: SOURCE_LABELS[roadmap.id] ?? roadmap.name,
    };
  });

  return (
    <section className="page active" id="page-sources">
      <h2 className="visually-hidden">
        <T th="แหล่งข่าว" />
      </h2>
      <div className="src-grid">
        {sources.map((source) => {
          // Wired sources (fetch/collector) have live health + counts; planned/manual ones
          // show their roadmap status and note so the whole pipeline is visible at a glance.
          if (!source.wired) {
            const reqLabel =
              source.req === "account"
                ? tr(lang, "ต้องใช้ account")
                : source.req === "byok"
                  ? tr(lang, "ต้องใช้ API key ของคุณ")
                  : "";
            return (
              <div className={`card src-card src-roadmap`} key={source.id}>
                <div className="card-head">
                  <h3>
                    <span className={`roadmap-dot roadmap-${source.status}`} aria-hidden="true" />
                    {source.name}
                  </h3>
                  <span className="badge-n">{source.status}</span>
                </div>
                <p className="src-detail src-status">
                  <b>{source.status}</b>
                  {source.note ? (
                    <>
                      {" · "}
                      {source.note}
                    </>
                  ) : null}
                </p>
                {reqLabel ? (
                  <p className="src-detail src-req">
                    <span className="src-req-badge">{reqLabel}</span>
                  </p>
                ) : null}
                <p className="src-detail src-connect-note">
                  <T th="ยังไม่เปิดใช้งาน — เมื่อเปิด ผู้ใช้แต่ละคนต้องเชื่อมต่อด้วย account หรือ API key ของตัวเอง ระบบไม่ได้ใช้ account เจ้าของระบบค้นหาให้" />
                </p>
              </div>
            );
          }
          const count = source.count;
          const last = source.last;
          const health = source.health;
          const stat = source.stat;
          const reasons = stat ? Object.entries(stat.byReason) : [];
          const earlierOnly = !last && count > 0;
          const label = earlierOnly
            ? writable
              ? tr(lang, "ไม่มีรอบใหม่")
              : tr(lang, "มีรายการจากรอบก่อน")
            : writable
              ? tr(lang, OWNER_LABEL[health.state])
              : tr(lang, PUBLIC_LABEL[health.state]);
          const detail = earlierOnly
            ? writable
              ? trTemplate(lang, "มี {count} รายการจากรอบก่อน", {
                  count: count.toLocaleString("en-US"),
                })
              : tr(lang, "ยังไม่มีรอบเก็บข้อมูลใหม่")
            : writable
              ? tr(lang, OWNER_DETAIL[health.state])
              : tr(lang, PUBLIC_DETAIL[health.state]);
          const rawError = !earlierOnly && health.state !== "ok" ? health.detail : "";
          return (
            <div className={`card src-card src-${health.state}`} key={source.id}>
              <div className="card-head">
                <h3>
                  <SourceIcon source={source.id} size={20} />
                  {source.name}
                </h3>
                <span className="badge-n">{count}</span>
              </div>
              <p className="src-detail src-status" title={rawError || undefined}>
                <b>
                  {label}
                  {writable && health.stale ? ` · ${tr(lang, "ข้อมูลเก่า")}` : ""}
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
                    {writable ? tr(lang, "ตรวจล่าสุด") : tr(lang, "อัปเดต")}{" "}
                    {relativeTime(last.at, lang)} {tr(lang, "ที่แล้ว")}
                  </>
                ) : null}
              </p>
              {writable && stat ? (
                <p
                  className="src-detail src-wrap"
                  title={tr(lang, "ตัวเลขรวมจากการเก็บล่าสุด แยกตาม keyword และนับซ้ำได้ถ้าอยู่หลาย scope")}
                >
                  {tr(lang, "รอบล่าสุด")} · {tr(lang, "รับ")} {stat.accepted.toLocaleString("en-US")} ·{" "}
                  {tr(lang, "ปัด")} {stat.rejected.toLocaleString("en-US")}
                  {reasons.length
                    ? ` (${reasons
                        .slice(0, 2)
                        .map(
                          ([reason, amount]) =>
                            `${reasonLabel(reason, lang)} ${amount.toLocaleString("en-US")}`,
                        )
                        .join(", ")}${reasons.length > 2 ? ` +${reasons.length - 2}` : ""})`
                    : ""}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
