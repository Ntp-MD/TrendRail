import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { T } from "@/components/i18n/language-provider";
import { ConfirmButton } from "@/components/live/confirm-button";
import { DismissibleDetails } from "@/components/live/dismissible-details";
import { FilterDisclosure } from "@/components/live/filter-disclosure";
import { ItemReturnFocus } from "@/components/live/item-return-focus";
import { ItemRows } from "@/components/live/item-rows";
import { ItemSelectionBar } from "@/components/live/item-selection-bar";
import { MarketViewSwitcher } from "@/components/live/market-view-switcher";
import { ProcessForm } from "@/components/live/process-form";
import { SourceMix, sourcesOnPage } from "@/components/live/source-mix";
import { loadTopTermsData, TopTermsPanel } from "@/components/live/top-terms-panel";
import { SubmitButton } from "@/components/submit-button";
import { REFRESH_VIEW_LIMIT } from "@/lib/collect/refresh-views";
import {
  ANALYSIS_MAX_ROWS,
  ANALYSIS_PROMPT,
  shouldShowExportCapNotice,
} from "@/lib/data/analysis-export";
import { queryItems, type SortKey } from "@/lib/data/items-query";
import { getSampleMetadata, SOURCE_LABELS, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { archiveItem, bulkArchive, bulkDelete, bulkMove, createItem, deleteItem } from "./actions";
import { refreshViews } from "./refresh-action";

export const dynamic = "force-dynamic";
export const maxDuration = 25;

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
  const q = sp.q ?? "";
  const source = sp.source ?? "";
  const sort = (SORTS.find((s) => s.key === sp.sort)?.key ?? "published") as SortKey;
  const dir = sp.dir === "asc" ? "asc" : "desc";
  const requestedPage = Number(sp.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [lang, scope] = await Promise.all([
    getLang(),
    resolveScope({
      keyword: sp.keyword,
      profile: sp.profile,
      days: sp.days,
    }),
  ]);
  const keyword = scope.keyword;
  const days = scope.days;

  // Unified market hub: ?view=terms renders the shared Top Terms panel on
  // this route instead of the signal table, preserving the scope params.
  if (sp.view === "terms") {
    const loaded = await loadTopTermsData({
      q: sp.q,
      keyword: sp.keyword,
      profile: sp.profile,
      days: sp.days,
      term: sp.term,
    });
    return (
      <section className="page active" id="page-items">
        <MarketViewSwitcher
          lang={lang}
          current="terms"
          keyword={keyword}
          profile={scope.profile ? String(scope.profile.id ?? scope.profile.name) : ""}
          days={days}
          term={sp.term ?? ""}
        />
        <TopTermsPanel {...loaded} action="/live/items" hidden={{ view: "terms" }} />
      </section>
    );
  }
  const today = isoDate("Asia/Bangkok");
  const savedSince = sp.savedSince ?? "";
  const from = sp.from ?? (days && !savedSince ? shiftDate(today, -days + 1) : "");
  const to = sp.to ?? "";
  const writable = isWritable();
  const sizeParam = Number(sp.size);
  const pageSize = PAGE_SIZES.includes(sizeParam) ? sizeParam : 25;

  const [data, metadata, workspaceContext] = await Promise.all([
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
      savedSince,
      to,
    }),
    // Keyword/source options come from a narrow sample read (keyword,source only); the
    // table rows come from queryItems, so no full summary or body/metric payload is needed.
    getSampleMetadata({ days }),
    getWorkspaceContext(),
  ]);
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canManageItems = caps.manageItems || (writable && !workspaceContext.enabled);
  const sources = Object.keys(metadata.bySource);
  const sourceOptions = [...new Set([...Object.keys(SOURCE_LABELS), ...sources])];
  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...metadata.keywords,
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
  const activeRange =
    !savedSince && quickRanges.find((range) => range.from === from && range.to === to)?.key;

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
      savedSince,
      from,
      to,
      ...patch,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value === undefined || value === "" || value === 0) continue;
      if (key === "sort" && value === "published") continue;
      if (key === "dir" && value === "desc") continue;
      if (key === "page" && value === 1) continue;
      if (key === "size" && value === 25) continue;
      params.set(key, String(value));
    }
    const query = params.toString();
    return `/live/items${query ? `?${query}` : ""}`;
  }

  if (page > data.pages) redirect(link({ page: data.pages }));
  const listView = link({}).split("?")[1] ?? "";
  const hasFilter = Boolean(
    q || keyword || scope.profile || source || from || to || days || savedSince,
  );
  const hasPublishedDateFilter = Boolean(from || to || (days && !savedSince));
  const activeFilterCount = [
    q,
    keyword,
    scope.profile,
    source,
    hasPublishedDateFilter,
    savedSince,
  ].filter(Boolean).length;
  const canCollect = caps.collect || (writable && !workspaceContext.enabled);
  const canExport = caps.exportData || (writable && !workspaceContext.enabled);
  const refreshIds = data.items.flatMap((item) =>
    item.source === "youtube" && item.id ? [item.id] : [],
  );
  const refreshBatches: string[][] = [];
  for (let start = 0; start < refreshIds.length; start += REFRESH_VIEW_LIMIT) {
    refreshBatches.push(refreshIds.slice(start, start + REFRESH_VIEW_LIMIT));
  }
  const offset = (page - 1) * pageSize;
  const exportParams = new URLSearchParams();
  for (const [key, value] of Object.entries({
    q,
    keyword,
    keywords: scope.keywords.join(","),
    savedSince,
    source,
    from,
    to,
    sort,
    dir,
  })) {
    if (!value) continue;
    if (key === "sort" && value === "published") continue;
    if (key === "dir" && value === "desc") continue;
    exportParams.set(key, value);
  }
  const exportHref = `/api/export/items${exportParams.size ? `?${exportParams}` : ""}`;
  const analysisHref = `/api/export/analysis${exportParams.size ? `?${exportParams}` : ""}`;
  const exportCapNoticeId = "items-export-cap-notice";
  const showExportCapNotice = shouldShowExportCapNotice(data.total, canExport);
  const exportCapLabel = ANALYSIS_MAX_ROWS.toLocaleString("en-US");
  const guideHref = `${analysisHref}${exportParams.size ? "&" : "?"}format=guide`;

  return (
    <section className="page active" id="page-items">
      <h2 className="visually-hidden">
        <T th="รายการทั้งหมด" />
      </h2>
      <MarketViewSwitcher
        lang={lang}
        current="items"
        keyword={keyword}
        profile={profileValue}
        days={days}
        term={sp.term ?? ""}
      />
      {sp.error === "jobs_table" ? (
        <div className="status err">Jobs table missing — run the jobs migration in Supabase.</div>
      ) : null}
      <section className="results-workbench" aria-labelledby="items-heading">
        <header className="library-toolbar">
          <div className="card-head items-card-head">
            <div className="items-heading">
              <h3 id="items-heading" tabIndex={-1}>
                {trTemplate(lang, "{count} รายการ", {
                  count: data.total.toLocaleString("en-US"),
                })}
              </h3>
              <p className="chart-note">{tr(lang, "คลิกหัวข้อเพื่อเปิดต้นฉบับ")}</p>
              {keyword || scope.profile?.name || days ? (
                <ul className="results-scope chart-note">
                  {keyword || scope.profile?.name ? (
                    <li>{keyword || scope.profile?.name}</li>
                  ) : null}
                  {days ? (
                    <li>
                      {savedSince
                        ? trTemplate(lang, "เก็บในช่วง {count} วันที่ผ่านมา", { count: String(days) })
                        : `${tr(lang, "ช่วง")} ${days} ${tr(lang, "วัน")}`}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
            <div className="cluster">
              <nav className="tbl-tabs" aria-label={tr(lang, "ช่วงวันที่")}>
                {quickRanges.map((range) => (
                  <Link
                    key={range.key}
                    href={link({
                      from: range.from,
                      to: range.to,
                      page: 1,
                      days: 0,
                      savedSince: "",
                    })}
                    className={activeRange === range.key ? "active" : undefined}
                    aria-current={activeRange === range.key ? "true" : undefined}
                  >
                    {tr(lang, range.label)}
                  </Link>
                ))}
              </nav>
              {canManageItems ? (
                <DismissibleDetails className="add-item items-add" name="items-utilities">
                  <summary className="btn btn-ghost btn-sm">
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
                        {sourceOptions.map((item) => (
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
                    <SubmitButton pendingTh="กำลังบันทึก…">
                      <T th="บันทึก" />
                    </SubmitButton>
                  </form>
                </DismissibleDetails>
              ) : null}

              {canCollect || canExport ? (
                <DismissibleDetails className="items-tools" name="items-utilities">
                  <summary className="btn btn-ghost btn-sm">
                    <T th="เครื่องมือ" />
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </summary>
                  <div className="items-tools-panel">
                    {canCollect ? (
                      <ProcessForm
                        action={!refreshIds.length ? undefined : refreshViews}
                        className="stack"
                        title={lang === "th" ? "กำลังเช็กยอดวิว YouTube…" : "Checking YouTube views…"}
                      >
                        <input
                          type="hidden"
                          name="workspaceId"
                          value={workspaceContext.workspace?.workspaceId ?? ""}
                        />
                        <input type="hidden" name="view" value={listView} />
                        {refreshBatches.length > 1 ? (
                          <label className="field-stack">
                            <span className="field-label">
                              {lang === "th"
                                ? "รายการ YouTube ในหน้านี้"
                                : "YouTube items on this page"}
                            </span>
                            <select name="itemIds">
                              {refreshBatches.map((batch, index) => {
                                const first = index * REFRESH_VIEW_LIMIT + 1;
                                return (
                                  <option key={batch[0]} value={batch.join(",")}>
                                    {first}–{first + batch.length - 1}
                                  </option>
                                );
                              })}
                            </select>
                          </label>
                        ) : (
                          <input
                            type="hidden"
                            name="itemIds"
                            value={refreshBatches[0]?.join(",") ?? ""}
                          />
                        )}
                        <SubmitButton
                          className="btn btn-ghost btn-sm"
                          disabled={!refreshIds.length}
                          pendingTh="กำลังรีเฟรช…"
                        >
                          {lang === "th" ? "อัปเดตยอดวิว YouTube" : "Refresh YouTube views"}
                        </SubmitButton>
                        <small>
                          {refreshIds.length
                            ? lang === "th"
                              ? `เช็ก YouTube ครั้งละสูงสุด ${REFRESH_VIEW_LIMIT} รายการ หากอ่านไม่ได้จะคงยอดเดิม`
                              : `Checks up to ${REFRESH_VIEW_LIMIT} YouTube items on this page per batch. Keeps saved counts if unavailable.`
                            : lang === "th"
                              ? "หน้านี้ไม่มีรายการ YouTube ให้อัปเดต"
                              : "No YouTube items to refresh on this page."}
                        </small>
                        <small>
                          {lang === "th"
                            ? "ยอดจาก TikTok และโฆษณายังคงใช้ค่าที่บันทึกไว้"
                            : "TikTok and ad metrics keep their saved values."}
                        </small>
                      </ProcessForm>
                    ) : null}
                    {canExport ? (
                      <>
                        {showExportCapNotice ? (
                          <p id={exportCapNoticeId} className="notice">
                            {lang === "th"
                              ? `ผลการกรองมีมากกว่า ${exportCapLabel} รายการ — ไฟล์ CSV ทั้งสองแบบจะจำกัดที่ ${exportCapLabel} รายการ โปรดกรองให้แคบลงเพื่อดาวน์โหลดได้ครบ`
                              : `Results exceed ${exportCapLabel} items — both CSV exports are capped at ${exportCapLabel} items. Narrow the filters to download everything.`}
                          </p>
                        ) : null}
                        <a
                          className="btn btn-ghost btn-sm"
                          href={exportHref}
                          aria-describedby={showExportCapNotice ? exportCapNoticeId : undefined}
                        >
                          <T th="ส่งออก CSV" />
                        </a>
                        <a
                          className="btn btn-ghost btn-sm"
                          href={analysisHref}
                          aria-describedby={showExportCapNotice ? exportCapNoticeId : undefined}
                        >
                          <T th="ส่งออกสำหรับ AI" />
                        </a>
                      </>
                    ) : null}
                    {canExport ? (
                      <details className="analysis-panel">
                        <summary className="btn btn-ghost">
                          <T th="รายละเอียดการส่งออก AI" />
                        </summary>
                        <p>
                          <T th="ดาวน์โหลดรายการที่ตรงกับตัวกรองเป็น CSV พร้อมคู่มือ Markdown และ prompt สำหรับ AI ของคุณ — TrendRail ไม่ได้ส่งข้อมูลออกไปที่ไหน" />
                        </p>
                        <div className="row-actions">
                          <a
                            className="btn btn-ghost"
                            href={analysisHref}
                            aria-describedby={showExportCapNotice ? exportCapNoticeId : undefined}
                          >
                            <T th="CSV ชุดข้อมูล" />
                          </a>
                          <a className="btn btn-ghost" href={guideHref}>
                            <T th="คู่มือ + prompt (Markdown)" />
                          </a>
                        </div>
                        <p className="analysis-note">
                          <T
                            th={
                              savedSince
                                ? "ส่งออกตามตัวกรองและช่วงเวลาที่เก็บข้อมูล"
                                : "ไม่รวมรายการที่ติ๊กเลือก — ใช้ตัวกรองเพื่อจำกัดขอบเขต และวันที่อ้างอิงจากค่า published ที่บันทึกไว้"
                            }
                          />
                        </p>
                        <pre>{ANALYSIS_PROMPT}</pre>
                      </details>
                    ) : null}
                  </div>
                </DismissibleDetails>
              ) : null}
            </div>
          </div>

          {/* next/form: filter submits as a client navigation after hydration; a native GET
              when JS is disabled. Query names, defaults and reset behavior are unchanged. */}
          <FilterDisclosure activeCount={activeFilterCount}>
            <Form
              key={JSON.stringify([keyword, q, source, sort, dir, profileValue, days, from, to])}
              className="items-filters"
              action="/live/items"
            >
              {profileValue ? <input type="hidden" name="profile" value={profileValue} /> : null}
              {pageSize !== 25 && <input type="hidden" name="size" value={pageSize} />}
              {savedSince && <input type="hidden" name="savedSince" value={savedSince} />}
              {days ? <input type="hidden" name="days" value={String(days)} /> : null}
              {/* Date range is set by the quick-range chips; carry it across submits. */}
              {from ? <input type="hidden" name="from" value={from} /> : null}
              {to ? <input type="hidden" name="to" value={to} /> : null}
              <label>
                <span className="results-field-label">
                  <T th="ค้นหา" />
                </span>
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder={tr(lang, "หัวข้อหรือแหล่งข่าว…")}
                />
              </label>
              <label>
                <span className="results-field-label">
                  <T th="คีย์เวิร์ด" />
                </span>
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
                <span className="results-field-label">
                  <T th="แหล่งข่าว" />
                </span>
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
                <span className="results-field-label">
                  <T th="เรียงตาม" />
                </span>
                <select name="sort" defaultValue={sort}>
                  {SORTS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {tr(lang, item.label)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="results-field-label">
                  <T th="ทิศทาง" />
                </span>
                <select name="dir" defaultValue={dir}>
                  <option value="desc">
                    <T th="มาก → น้อย" />
                  </option>
                  <option value="asc">
                    <T th="น้อย → มาก" />
                  </option>
                </select>
              </label>
              <span className="filter-buttons">
                <button className="btn btn-primary" type="submit">
                  <T th="กรอง" />
                </button>
                <Link className="btn btn-ghost" href="/live/items">
                  <T th="รีเซ็ต" />
                </Link>
              </span>
            </Form>
          </FilterDisclosure>
        </header>

        <SourceMix
          title={lang === "th" ? "รายการในหน้านี้" : "Items on this page"}
          counts={sourcesOnPage(data.items)}
          lang={lang}
          sourceHref={(source) => link({ source, page: 1 })}
        />

        <ItemReturnFocus />
        <form
          key={JSON.stringify([listView, data.items.map((item) => item.id)])}
          action={bulkArchive}
        >
          {canManageItems ? <ItemSelectionBar remove={bulkDelete} move={bulkMove} /> : null}
          <div className="tbl-scroll">
            {data.items.length ? (
              <ItemRows
                items={data.items}
                showDetails
                lang={lang}
                selectable={canManageItems}
                actions={
                  canManageItems
                    ? (item) => (
                        <DismissibleDetails className="row-menu">
                          <summary
                            className="icon-btn"
                            aria-label={tr(lang, "จัดการรายการ")}
                            title={tr(lang, "จัดการรายการ")}
                          >
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="5" r="1.5" />
                              <circle cx="12" cy="12" r="1.5" />
                              <circle cx="12" cy="19" r="1.5" />
                            </svg>
                          </summary>
                          <div className="row-menu-panel row-actions">
                            <Link
                              className="mini-btn row-menu-item"
                              href={`/live/items/${item.id}/edit${listView ? `?view=${encodeURIComponent(listView)}` : ""}`}
                            >
                              <T th="แก้ไข" />
                            </Link>
                            <SubmitButton
                              className="mini-btn row-menu-item"
                              pendingTh="กำลังดำเนินการ…"
                              formAction={archiveItem.bind(null, item.id!)}
                            >
                              <T th="เก็บเข้าคลัง" />
                            </SubmitButton>
                            <ConfirmButton
                              formAction={deleteItem.bind(null, item.id!)}
                              className="mini-btn danger row-menu-item"
                              title={tr(lang, "ลบรายการ")}
                              message={tr(lang, "รายการจะถูกย้ายไปถังขยะ และกู้คืนได้ภายใน 7 วัน")}
                              confirmLabel={tr(lang, "ลบ")}
                            >
                              <T th="ลบ" />
                            </ConfirmButton>
                          </div>
                        </DismissibleDetails>
                      )
                    : undefined
                }
              />
            ) : (
              <div className="empty">
                <p>
                  <T th={hasFilter ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ยังไม่มีรายการที่ใช้งานอยู่"} />
                </p>
                {hasFilter ? (
                  <Link className="btn btn-ghost" href="/live/items">
                    <T th="ล้างตัวกรอง" />
                  </Link>
                ) : canCollect ? (
                  <Link className="btn btn-primary" href="/live#q">
                    <T th="ไปเก็บข้อมูล" />
                  </Link>
                ) : null}
              </div>
            )}
          </div>
        </form>

        <div className="pager">
          <span className="results-scope">
            <span>
              {tr(lang, "หน้า")} {data.page} / {data.pages}
            </span>
            {data.items.length
              ? trTemplate(lang, "แสดง {first}–{last} จาก {total} รายการ", {
                  first: String(offset + 1),
                  last: String(offset + data.items.length),
                  total: data.total.toLocaleString(lang),
                })
              : trTemplate(lang, "{count} รายการ", { count: "0" })}
          </span>
          {/* biome-ignore lint/a11y/useSemanticElements: styled grouping span; fieldset would change the results header layout */}
          <span className="per-page" role="group" aria-label={tr(lang, "ต่อหน้า")}>
            <span className="per-page-label">
              <T th="ต่อหน้า" />
            </span>
            {PAGE_SIZES.map((size) => (
              <Link
                key={size}
                href={link({ size, page: 1 })}
                className={`chip qd${pageSize === size ? " active" : ""}`}
                aria-current={pageSize === size ? "true" : undefined}
              >
                {size}
              </Link>
            ))}
          </span>
          <div className="pager-btns">
            {data.page > 1 && (
              <Link className="btn btn-ghost btn-sm" href={link({ page: data.page - 1 })}>
                <T th="ก่อนหน้า" />
              </Link>
            )}
            {data.page < data.pages && (
              <Link className="btn btn-ghost btn-sm" href={link({ page: data.page + 1 })}>
                <T th="ถัดไป" />
              </Link>
            )}
          </div>
        </div>
      </section>
    </section>
  );
}
