import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ItemRows } from "@/components/live/item-rows";
import { JobStatus } from "@/components/live/job-status";
import { ANALYSIS_PROMPT } from "@/lib/data/analysis-export";
import { queryItems, type SortKey } from "@/lib/data/items-query";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
import { archiveItem, bulkArchive, bulkDelete, bulkMove, createItem, deleteItem } from "./actions";
import { enqueueRefresh } from "./refresh-action";

export const dynamic = "force-dynamic";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "score", label: "Reach" },
  { key: "published", label: "วันที่" },
  { key: "created_at", label: "บันทึกเมื่อ" },
  { key: "source", label: "แหล่งข่าว" },
  { key: "title", label: "หัวข้อ" },
];

const PAGE_SIZES = [25, 50, 100, 200];

function isoDate(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const q = sp.q ?? "";
  const source = sp.source ?? "";
  const sort = (SORTS.find((s) => s.key === sp.sort)?.key ?? "score") as SortKey;
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number(sp.page) || 1);
  const scope = await resolveScope({
    keyword: sp.keyword,
    profile: sp.profile,
    days: sp.days,
  });
  const keyword = scope.keyword;
  const days = scope.days;
  const today = isoDate("Asia/Bangkok");
  const from = sp.from ?? (days ? shiftDate(today, -days + 1) : "");
  const to = sp.to ?? "";
  const job = sp.job;
  const writable = isWritable();
  const sizeParam = Number(sp.size);
  const pageSize = PAGE_SIZES.includes(sizeParam) ? sizeParam : 25;

  const [data, summary] = await Promise.all([
    queryItems({
      state: "active",
      q,
      keyword,
      keywords: scope.keywords,
      source,
      sort,
      dir,
      page,
      pageSize,
      from,
      to,
    }),
    getSummary({ days }),
  ]);
  const sources = Object.keys(summary.bySource);
  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...summary.items.map((item) => item.keyword),
      keyword,
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const profileValue = scope.profile ? String(scope.profile.id ?? scope.profile.name) : "";

  const quickRanges = [
    { key: "all", label: "ทั้งหมด", from: "", to: "" },
    { key: "today", label: "วันนี้", from: today, to: today },
    { key: "7d", label: "7 วัน", from: shiftDate(today, -6), to: today },
    { key: "30d", label: "30 วัน", from: shiftDate(today, -29), to: today },
  ];
  const activeRange = quickRanges.find((range) => range.from === from && range.to === to)?.key;

  function link(patch: Record<string, string | number | undefined>) {
    const params = new URLSearchParams();
    const merged = {
      q,
      keyword,
      profile: profileValue,
      source,
      sort,
      dir,
      page,
      days,
      size: pageSize,
      from,
      to,
      ...patch,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value === undefined || value === "" || value === 0) continue;
      if (key === "sort" && value === "score") continue;
      if (key === "dir" && value === "desc") continue;
      if (key === "page" && value === 1) continue;
      if (key === "size" && value === 25) continue;
      params.set(key, String(value));
    }
    const query = params.toString();
    return `/live/items${query ? `?${query}` : ""}`;
  }

  const exportParams = new URLSearchParams();
  for (const [key, value] of Object.entries({
    q,
    keyword,
    keywords: scope.keywords.join(","),
    source,
    from,
    to,
    sort,
    dir,
  })) {
    if (!value) continue;
    if (key === "sort" && value === "score") continue;
    if (key === "dir" && value === "desc") continue;
    exportParams.set(key, value);
  }
  const exportHref = `/api/export/items${exportParams.size ? `?${exportParams}` : ""}`;
  const analysisHref = `/api/export/analysis${exportParams.size ? `?${exportParams}` : ""}`;
  const guideHref = `${analysisHref}${exportParams.size ? "&" : "?"}format=guide`;

  return (
    <section className="page active" id="page-items">
      <h2 className="visually-hidden">
        <T th="รายการทั้งหมด" />
      </h2>
      {job ? <JobStatus jobId={Number(job)} /> : null}
      {sp.error === "jobs_table" ? (
        <div className="status err">Jobs table missing — run the jobs migration in Supabase.</div>
      ) : null}
      <div className="card">
        <div className="card-head">
          <h3>
            <T th="รายการทั้งหมด" /> ({data.total.toLocaleString("en-US")})
          </h3>
          <span className="chart-note">
            {keyword || scope.profile?.name ? `${keyword || scope.profile?.name} · ` : ""}
            {days ? `${tr(lang, "ช่วง")} ${days} ${tr(lang, "วัน")} · ` : ""}
            {tr(lang, "คลิกหัวข้อเพื่อเปิดต้นฉบับ")} ·{" "}
            {tr(lang, dir === "desc" ? "มาก → น้อย" : "น้อย → มาก")}
          </span>
        </div>

        <form className="items-filters" action="/live/items" method="get">
          {profileValue ? <input type="hidden" name="profile" value={profileValue} /> : null}
          {days ? <input type="hidden" name="days" value={String(days)} /> : null}
          <label>
            <T th="คีย์เวิร์ด" />
            <select name="keyword" defaultValue={keyword}>
              <option value="">
                <T th="ทุกคีย์เวิร์ด" />
              </option>
              {keywordOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label>
            <T th="ค้นหา" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder={tr(lang, "หัวข้อหรือแหล่งข่าว…")}
            />
          </label>
          <label>
            <T th="แหล่งข่าว" />
            <select name="source" defaultValue={source}>
              <option value="">
                <T th="ทุกแหล่งข่าว" />
              </option>
              {sources.map((item) => (
                <option key={item} value={item}>
                  {sourceLabel(item)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <T th="เรียงตาม" />
            <select name="sort" defaultValue={sort}>
              {SORTS.map((item) => (
                <option key={item.key} value={item.key}>
                  {tr(lang, item.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <T th="ทิศทาง" />
            <select name="dir" defaultValue={dir}>
              <option value="desc">
                <T th="มาก → น้อย" />
              </option>
              <option value="asc">
                <T th="น้อย → มาก" />
              </option>
            </select>
          </label>
          <label>
            <T th="ตั้งแต่" />
            <input type="date" name="from" defaultValue={from} />
          </label>
          <label>
            <T th="ถึง" />
            <input type="date" name="to" defaultValue={to} />
          </label>
          <label>
            <T th="ต่อหน้า" />
            <select name="size" defaultValue={String(pageSize)}>
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" type="submit">
            <T th="กรอง" />
          </button>
          <Link className="btn btn-ghost" href="/live/items">
            <T th="รีเซ็ต" />
          </Link>
        </form>

        {/* biome-ignore lint/a11y/useSemanticElements: styled grouping div; fieldset would change layout */}
        <div className="quick-dates" role="group" aria-label="Quick date range">
          {quickRanges.map((range) => (
            <Link
              key={range.key}
              href={link({ from: range.from, to: range.to, page: 1, days: 0 })}
              className={`chip qd${activeRange === range.key ? " active" : ""}`}
              aria-current={activeRange === range.key ? "true" : undefined}
            >
              {tr(lang, range.label)}
            </Link>
          ))}
        </div>

        {writable ? (
          <details className="add-item">
            <summary
              className="btn btn-ghost"
              style={{ display: "inline-block", marginBottom: 12 }}
            >
              + <T th="เพิ่มรายการ" />
            </summary>
            <form action={createItem} className="item-form">
              <label>
                Keyword
                <input name="keyword" placeholder={tr(lang, "เช่น AI agent")} required />
              </label>
              <label>
                <T th="แหล่งข่าว" />
                <select name="source" defaultValue="youtube">
                  {sources.map((item) => (
                    <option key={item} value={item}>
                      {sourceLabel(item)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                URL
                <input name="url" type="url" placeholder="https://…" required />
              </label>
              <label>
                <T th="หัวข้อ" />
                <input name="title" placeholder={tr(lang, "หัวข้อที่ต้องการบันทึก")} required />
              </label>
              <label>
                <T th="ช่อง / เพจ" />
                <input name="author" placeholder={tr(lang, "ชื่อช่องหรือเพจ")} />
              </label>
              <label>
                Reach
                <input name="score" type="number" min="0" step="1" placeholder="0" />
              </label>
              <button className="btn btn-primary" type="submit">
                <T th="บันทึก" />
              </button>
            </form>
          </details>
        ) : null}

        <div className="card-head" style={{ marginTop: 4 }}>
          <h3>
            <T th="ผลลัพธ์" />
          </h3>
          <div className="row-actions">
            {writable ? (
              <form action={enqueueRefresh}>
                <input type="hidden" name="q" value={q} />
                <button
                  className="btn btn-ghost"
                  type="submit"
                  title={tr(
                    lang,
                    "Refresh YouTube view counts for this keyword; with no keyword, refresh all active items",
                  )}
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th="รีเฟรชยอดวิว" />
                </button>
              </form>
            ) : null}
            <a
              className="btn btn-ghost"
              href={exportHref}
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              <T th="ส่งออก CSV" />
            </a>
            <a
              className="btn btn-ghost"
              href={analysisHref}
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              <T th="ส่งออกสำหรับ AI" />
            </a>
          </div>
        </div>

        <details className="analysis-panel">
          <summary className="btn btn-ghost">
            <T th="รายละเอียดการส่งออก AI" />
          </summary>
          <p>
            <T th="ดาวน์โหลดรายการที่ตรงกับตัวกรองเป็น CSV พร้อมคู่มือ Markdown และ prompt สำหรับ AI ของคุณ — TrendRail ไม่ได้ส่งข้อมูลออกไปที่ไหน" />
          </p>
          <div className="row-actions">
            <a className="btn btn-ghost" href={analysisHref}>
              <T th="CSV ชุดข้อมูล" />
            </a>
            <a className="btn btn-ghost" href={guideHref}>
              <T th="คู่มือ + prompt (Markdown)" />
            </a>
          </div>
          <p className="analysis-note">
            <T th="ไม่รวมรายการที่ติ๊กเลือก — ใช้ตัวกรองเพื่อจำกัดขอบเขต และวันที่อ้างอิงจากค่า published ที่บันทึกไว้" />
          </p>
          <pre>{ANALYSIS_PROMPT}</pre>
        </details>

        <form action={bulkArchive}>
          <div className="tbl-scroll">
            {data.items.length ? (
              <ItemRows
                items={data.items}
                selectable={writable}
                actions={
                  writable
                    ? (item) => (
                        <div className="row-actions">
                          <Link className="mini-btn" href={`/live/items/${item.id}/edit`}>
                            <T th="แก้ไข" />
                          </Link>
                          <button
                            className="mini-btn"
                            type="submit"
                            formAction={archiveItem.bind(null, item.id!)}
                          >
                            <T th="เก็บเข้าคลัง" />
                          </button>
                          <button
                            className="mini-btn danger"
                            type="submit"
                            formAction={deleteItem.bind(null, item.id!)}
                          >
                            <T th="ลบ" />
                          </button>
                        </div>
                      )
                    : undefined
                }
              />
            ) : (
              <div className="empty">
                <T th="ไม่พบรายการที่ตรงกับเงื่อนไข — ลองล้างตัวกรองหรือเก็บข้อมูลเพิ่ม" />
              </div>
            )}
          </div>

          {writable ? (
            <div className="bulk-bar bulk-bar-live">
              <button className="btn btn-ghost" type="submit">
                <T th="เก็บเข้าคลัง" />
              </button>
              <button className="btn btn-ghost" type="submit" formAction={bulkDelete}>
                <T th="ลบที่เลือก" />
              </button>
              <input
                name="to_keyword"
                placeholder={tr(lang, "ย้ายไป keyword…")}
                aria-label={tr(lang, "ย้ายไป keyword…")}
              />
              <button className="btn btn-ghost" type="submit" formAction={bulkMove}>
                <T th="ย้าย" />
              </button>
            </div>
          ) : null}
        </form>

        <div className="pager">
          <span>
            {tr(lang, "หน้า")} {data.page} / {data.pages} · {pageSize} {tr(lang, "รายการ")}
          </span>
          <div className="pager-btns">
            {data.page > 1 && (
              <Link href={link({ page: data.page - 1 })}>
                ← <T th="ก่อนหน้า" />
              </Link>
            )}
            {data.page < data.pages && (
              <Link href={link({ page: data.page + 1 })}>
                <T th="ถัดไป" /> →
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
