import { type Lang, tr } from "@/lib/i18n";

/**
 * Last-collection time for a Sources row, rendered on the server.
 *
 * No record (`at` null/undefined) keeps the "Not collected yet" copy. A recorded
 * but invalid or future timestamp shows "No timestamp" instead of a time element
 * with an orphaned "ago". Valid past or exact-now timestamps floor the elapsed
 * unit: completed minutes below 60, hours below 48, then days from exactly 48h.
 * The original `at` string is retained verbatim as the time element's dateTime.
 */
export function SourceCollectionTime({
  at,
  lang,
  now = Date.now(),
}: {
  at: string | null | undefined;
  lang: Lang;
  now?: number;
}) {
  if (at == null) {
    return <span className="src-dim">{tr(lang, "ยังไม่เก็บข้อมูล")}</span>;
  }
  const then = Date.parse(at);
  if (!Number.isFinite(then) || then > now) {
    return <span className="src-dim">{tr(lang, "ไม่มีข้อมูลเวลา")}</span>;
  }
  const minutes = Math.floor((now - then) / 60_000);
  let label: string;
  if (minutes < 60) {
    label = `${minutes} ${tr(lang, "นาที")}`;
  } else {
    const hours = Math.floor(minutes / 60);
    label =
      hours < 48 ? `${hours} ${tr(lang, "ชม.")}` : `${Math.floor(hours / 24)} ${tr(lang, "วัน")}`;
  }
  return (
    <time className="src-dim tnum" dateTime={at}>
      {label} {tr(lang, "ที่แล้ว")}
    </time>
  );
}
