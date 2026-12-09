import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteItem, restoreItem } from "@/app/live/(shell)/items/actions";
import { T } from "@/components/i18n/language-provider";
import { ConfirmForm } from "@/components/live/confirm-form";
import { ItemRows } from "@/components/live/item-rows";
import { SourceMix, sourcesOnPage } from "@/components/live/source-mix";
import { SubmitButton } from "@/components/submit-button";
import { countArchived, queryItems } from "@/lib/data/items-query";
import { sourceLabel } from "@/lib/data/live";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const source = sp.source ?? "";
  const q = (sp.q ?? "").trim();
  const requestedPage = Number(sp.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  function href(patch: { source?: string; q?: string; page?: number }) {
    const merged = { source, q, page, ...patch };
    const params = new URLSearchParams();
    if (merged.source) params.set("source", merged.source);
    if (merged.q) params.set("q", merged.q);
    if (merged.page > 1) params.set("page", String(merged.page));
    const query = params.toString();
    return `/live/archive${query ? `?${query}` : ""}`;
  }

  const rangeStart = (page - 1) * PAGE_SIZE;
  if (
    page > 1 &&
    (!Number.isSafeInteger(rangeStart) || !Number.isSafeInteger(rangeStart + PAGE_SIZE - 1))
  ) {
    redirect(href({ page: 1 }));
  }
  const writable = isWritable();
  const [counts, data, workspaceContext] = await Promise.all([
    countArchived(),
    queryItems({ state: "archived", source, q, page, pageSize: PAGE_SIZE }).catch(
      (error: unknown) => {
        const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
        if (page > 1 && cause?.code === "PGRST103") redirect(href({ page: 1 }));
        throw error;
      },
    ),
    getWorkspaceContext(),
  ]);
  if (page > data.pages) redirect(href({ page: 1 }));
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canManage = caps.manageItems || (writable && !workspaceContext.enabled);

  const tabs = Object.entries(counts.bySource).sort((a, b) => b[1] - a[1]);

  return (
    <section className="page active" id="page-archive">
      <h2 className="visually-hidden">
        <T th="คลังเก็บ" />
      </h2>
      <div className="archive-index">
        <nav className="archive-sources" aria-label={tr(lang, "คลังเก็บตามแหล่งข่าว")}>
          <p>{tr(lang, "คลังเก็บตามแหล่งข่าว")}</p>
          <Link href={href({ source: "", page: 1 })} aria-current={!source ? "page" : undefined}>
            <span>{tr(lang, "ทั้งหมด")}</span>
            <b>{counts.total.toLocaleString(lang)}</b>
          </Link>
          {tabs.map(([item, count]) => (
            <Link
              key={item}
              href={href({ source: item, page: 1 })}
              aria-current={source === item ? "page" : undefined}
            >
              <span>{sourceLabel(item)}</span>
              <b>{count.toLocaleString(lang)}</b>
            </Link>
          ))}
        </nav>
        <section className="archive-results" aria-labelledby="archive-results-title">
          <header className="library-toolbar">
            <div className="card-head">
              <h3 id="archive-results-title">
                <T th="รายการในคลัง" />
              </h3>
              <span className="archive-result-count">
                {trTemplate(lang, "{count} รายการ", { count: data.total.toLocaleString(lang) })}
              </span>
            </div>
            <p className="chart-note">{source ? sourceLabel(source) : tr(lang, "เก็บไว้ดูภายหลัง")}</p>
            {/* next/form: archive filter submits as a client navigation after hydration; native
              GET without JS. Query names, hidden source and reset behavior are unchanged. */}
            {counts.total > 0 || q || source ? (
              <Form className="items-filters" action="/live/archive">
                <label>
                  <T th="ค้นหา" />
                  <input
                    type="search"
                    name="q"
                    defaultValue={q}
                    placeholder={tr(lang, "กรองหัวข้อ/แหล่งข่าว…")}
                  />
                </label>
                {source ? <input type="hidden" name="source" value={source} /> : null}
                <button className="btn btn-primary" type="submit">
                  <T th="กรอง" />
                </button>
                <Link className="btn btn-ghost" href={href({ q: "", page: 1 })}>
                  <T th="รีเซ็ต" />
                </Link>
              </Form>
            ) : null}
          </header>
          <div className="tbl-scroll">
            {data.items.length ? (
              <ItemRows
                items={data.items}
                lang={lang}
                lifecycleDate="archived_at"
                actions={
                  canManage
                    ? (item) => (
                        <div className="row-actions">
                          <form action={restoreItem.bind(null, item.id!)}>
                            <SubmitButton className="mini-btn" pendingTh="กำลังดำเนินการ…">
                              {tr(lang, "คืนค่า")}
                            </SubmitButton>
                          </form>
                          <ConfirmForm
                            action={deleteItem.bind(null, item.id!)}
                            title={tr(lang, "ลบรายการ")}
                            message={tr(lang, "รายการจะถูกย้ายไปถังขยะ และกู้คืนได้ภายใน 7 วัน")}
                            confirmLabel={tr(lang, "ลบ")}
                          >
                            <button className="mini-btn danger" type="submit">
                              {tr(lang, "ลบ")}
                            </button>
                          </ConfirmForm>
                        </div>
                      )
                    : undefined
                }
              />
            ) : (
              <div className="empty">
                {source || q ? (
                  <>
                    <p>
                      <T th="ไม่พบรายการที่ตรงกับตัวกรอง" />
                    </p>
                    <Link
                      className="btn btn-ghost btn-sm"
                      href={href({ source: "", q: "", page: 1 })}
                    >
                      <T th="ล้างตัวกรอง" />
                    </Link>
                  </>
                ) : (
                  <>
                    <p>
                      <T th="คลังยังว่าง — ไปที่รายการทั้งหมดแล้วเลือกเก็บเข้าคลังจากแถวนั้น" />
                    </p>
                    <Link className="btn btn-ghost btn-sm" href="/live/items">
                      <T th="รายการทั้งหมด" />
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>
          {data.pages > 1 && (
            <div className="pager">
              <span>
                <T th="หน้า" /> {data.page} / {data.pages}
              </span>
              <div className="pager-btns">
                {data.page > 1 && (
                  <Link className="btn btn-ghost btn-sm" href={href({ page: data.page - 1 })}>
                    <T th="ก่อนหน้า" />
                  </Link>
                )}
                {data.page < data.pages && (
                  <Link className="btn btn-ghost btn-sm" href={href({ page: data.page + 1 })}>
                    <T th="ถัดไป" />
                  </Link>
                )}
              </div>
            </div>
          )}
          <SourceMix
            title={lang === "th" ? "รายการในคลังที่แสดง" : "Archived items on this page"}
            counts={sourcesOnPage(data.items)}
            lang={lang}
            sourceHref={(item) => href({ source: item, page: 1 })}
          />
        </section>
      </div>
    </section>
  );
}
