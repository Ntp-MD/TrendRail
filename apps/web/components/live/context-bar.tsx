import Link from "next/link";

import type { Scope } from "@/lib/data/scope";

const RANGES: [number, string][] = [
  [7, "7 วัน"],
  [30, "30 วัน"],
  [0, "ทั้งหมด"],
];

/** URL-persisted profile/keyword/range picker shared by the research pages. */
export function ContextBar({
  action,
  scope,
  keywordOptions,
  total,
  hidden = {},
}: {
  action: string;
  scope: Scope;
  keywordOptions: string[];
  total?: number;
  hidden?: Record<string, string>;
}) {
  return (
    <form className="context-bar" action={action} method="get">
      {Object.entries(hidden).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {scope.profiles.length ? (
        <label>
          ลูกค้า / โปรไฟล์
          <select
            name="profile"
            defaultValue={scope.profile ? String(scope.profile.id ?? scope.profile.name) : ""}
          >
            <option value="">ทุกโปรไฟล์</option>
            {scope.profiles.map((row) => (
              <option key={row.id ?? row.name} value={row.id ?? row.name}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        คีย์เวิร์ด
        <input
          name="keyword"
          list="scope-keywords"
          defaultValue={scope.keyword}
          placeholder="ทุกคีย์เวิร์ด"
        />
      </label>
      <datalist id="scope-keywords">
        {keywordOptions.map((keyword) => (
          <option key={keyword} value={keyword} />
        ))}
      </datalist>
      <label>
        ช่วงเวลา
        <select name="days" defaultValue={String(scope.days)}>
          {RANGES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button className="btn btn-primary" type="submit">
        ใช้ตัวกรอง
      </button>
      <Link className="btn btn-ghost" href={action}>
        ล้าง
      </Link>
      <span className="context-scope">
        กำลังดู <b>{scope.label}</b> · {scope.rangeLabel}
        {typeof total === "number" ? ` · ${total.toLocaleString("en-US")} รายการ` : ""}
      </span>
    </form>
  );
}
