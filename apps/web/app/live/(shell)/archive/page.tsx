import Form from "next/form";
import Link from "next/link";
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
import { appVariant, isWritable } from "@/lib/variant";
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
  const page = Math.max(1, Number(sp.page) || 1);
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const [counts, data, workspaceContext] = await Promise.all([
    countArchived(),
    queryItems({ state: "archived", source, q, page, pageSize: PAGE_SIZE }),
    getWorkspaceContext(),
  ]);
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canManage = caps.manageItems || (writable && !workspaceContext.enabled);

  function href(patch: { source?: string; q?: string; page?: number }) {
    const merged = { source, q, page, ...patch };
    const params = new URLSearchParams();
    if (merged.source) params.set("source", merged.source);
    if (merged.q) params.set("q", merged.q);
    if (merged.page > 1) params.set("page", String(merged.page));
    const query = params.toString();
    return `/live/archive${query ? `?${query}` : ""}`;
  }

  const tabs = Object.entries(counts.bySource).sort((a, b) => b[1] - a[1]);

  return (
    <section className="page active" id="page-archive">
      <h2 className="visually-hidden">
        <T th="คลังเก็บ" />
      </h2>
      <SourceMix
        title={lang === "th" ? "รายการในคลังที่แสดง" : "Archived items on this page"}
        counts={sourcesOnPage(data.items)}
        lang={lang}
        sourceHref={(source) => href({ source, page: 1 })}
      />
      <div className="card table-panel">
        <header className="library-toolbar">
          <div className="card-head">
            <h3>
              <T th="รายการในคลัง" /> ({data.total.toLocaleString("en-US")})
            </h3>
            <span className="chart-note">
              {source ? sourceLabel(source) : tr(lang, "เก็บไว้ดูภายหลัง")}
              {q ? ` · ${trTemplate(lang, "ค้นหา “{q}”", { q })}` : ""}
            </span>
          </div>
          {/* next/form: archive filter submits as a client navigation after hydration; native
              GET without JS. Query names, hidden source and reset behavior are unchanged. */}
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
          <div className="tbl-tabs" role="tablist" aria-label={tr(lang, "คลังเก็บตามแหล่งข่าว")}>
            <Link
              href={href({ source: "", page: 1 })}
              className={source ? "" : "active"}
              role="tab"
              aria-selected={!source}
            >
              {trTemplate(lang, "ทั้งหมด {count}", { count: String(counts.total) })}
            </Link>
            {tabs.map(([item, count]) => (
              <Link
                key={item}
                href={href({ source: item, page: 1 })}
                className={source === item ? "active" : ""}
                role="tab"
                aria-selected={source === item}
              >
                {sourceLabel(item)} {count}
              </Link>
            ))}
          </div>
        </header>
        <div className="tbl-scroll">
          {data.items.length ? (
            <ItemRows
              items={data.items}
              lang={lang}
              actions={
                canManage || preview
                  ? (item) => (
                      <div className="row-actions">
                        <form action={preview ? undefined : restoreItem.bind(null, item.id!)}>
                          <SubmitButton
                            className="mini-btn"
                            disabled={preview}
                            pendingTh="กำลังดำเนินการ…"
                          >
                            {tr(lang, "คืนค่า")}
                          </SubmitButton>
                        </form>
                        {preview ? (
                          <button className="mini-btn danger" type="button" disabled>
                            {tr(lang, "ลบ")}
                          </button>
                        ) : (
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
                        )}
                      </div>
                    )
                  : undefined
              }
            />
          ) : (
            <div className="empty">
              <T th="คลังยังว่าง — ไปที่รายการทั้งหมดแล้วเลือกเก็บเข้าคลังจากแถวนั้น" />
            </div>
          )}
        </div>
        {data.pages > 1 && (
          <div className="pager">
            <span>
              Page {data.page} / {data.pages}
            </span>
            <div className="pager-btns">
              {data.page > 1 && <Link href={href({ page: data.page - 1 })}>← Prev</Link>}
              {data.page < data.pages && <Link href={href({ page: data.page + 1 })}>Next →</Link>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
