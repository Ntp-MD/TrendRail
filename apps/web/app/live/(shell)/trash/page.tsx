import Link from "next/link";
import { redirect } from "next/navigation";

import { ConfirmForm } from "@/components/live/confirm-form";
import { ItemRows } from "@/components/live/item-rows";
import { SourceMix, sourcesOnPage } from "@/components/live/source-mix";
import { SubmitButton } from "@/components/submit-button";
import { queryItems } from "@/lib/data/items-query";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";

import { purgeItem, restoreItem } from "../items/actions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function TrashPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const requestedPage = Number(sp.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const rangeStart = (page - 1) * PAGE_SIZE;
  if (
    page > 1 &&
    (!Number.isSafeInteger(rangeStart) || !Number.isSafeInteger(rangeStart + PAGE_SIZE - 1))
  ) {
    redirect("/live/trash");
  }
  const writable = isWritable();
  const [data, workspaceContext] = await Promise.all([
    queryItems({ state: "trash", page, pageSize: PAGE_SIZE }).catch((error: unknown) => {
      const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
      if (page > 1 && cause?.code === "PGRST103") redirect("/live/trash");
      throw error;
    }),
    getWorkspaceContext(),
  ]);
  if (page > 1 && page > data.pages) redirect("/live/trash");
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canManage = caps.manageItems || (writable && !workspaceContext.enabled);
  return (
    <section className="page active" id="page-trash">
      <h2 className="visually-hidden">{tr(lang, "ถังขยะ")}</h2>
      <section className="recovery-ledger" aria-labelledby="recovery-title">
        <header className="recovery-head">
          <h3 id="recovery-title">{lang === "th" ? "รายการที่ลบ" : "Deleted items"}</h3>
          <p className="chart-note">
            {trTemplate(lang, "{count} รายการ", {
              count: data.total.toLocaleString(lang),
            })}
          </p>
        </header>
        <div className="tbl-scroll tbl-tall">
          {data.items.length ? (
            <ItemRows
              items={data.items}
              lang={lang}
              lifecycleDate="deleted_at"
              actions={
                canManage
                  ? (item) => (
                      <div className="row-actions">
                        <form action={restoreItem.bind(null, item.id!)}>
                          <SubmitButton className="mini-btn" pendingTh="กำลังดำเนินการ…">
                            {tr(lang, "กู้คืน")}
                          </SubmitButton>
                        </form>
                        <ConfirmForm
                          action={purgeItem.bind(null, item.id!)}
                          title={tr(lang, "ลบถาวร")}
                          message={tr(lang, "รายการนี้จะถูกลบออกจากฐานข้อมูลอย่างถาวรและกู้คืนไม่ได้")}
                          confirmLabel={tr(lang, "ลบถาวร")}
                        >
                          <button className="mini-btn danger" type="submit">
                            {tr(lang, "ลบถาวร")}
                          </button>
                        </ConfirmForm>
                      </div>
                    )
                  : undefined
              }
            />
          ) : (
            <div className="empty">
              <p>{lang === "th" ? "ไม่มีรายการในถังขยะหน้านี้" : "No deleted items on this page."}</p>
              <Link className="btn btn-ghost btn-sm" href="/live/items">
                {tr(lang, "รายการทั้งหมด")}
              </Link>
            </div>
          )}
        </div>
        {data.pages > 1 ? (
          <div className="pager">
            <span className="recovery-page-count">
              <span>
                {tr(lang, "หน้า")} {data.page} / {data.pages}
              </span>
              {trTemplate(lang, "{count} รายการ", {
                count: data.items.length.toLocaleString(lang),
              })}
            </span>
            <div className="pager-btns">
              {data.page > 1 ? (
                <Link className="btn btn-ghost btn-sm" href={`/live/trash?page=${data.page - 1}`}>
                  {tr(lang, "ก่อนหน้า")}
                </Link>
              ) : null}
              {data.page < data.pages ? (
                <Link className="btn btn-ghost btn-sm" href={`/live/trash?page=${data.page + 1}`}>
                  {tr(lang, "ถัดไป")}
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
      <SourceMix
        title={lang === "th" ? "รายการในถังขยะที่แสดง" : "Deleted items on this page"}
        counts={sourcesOnPage(data.items)}
        lang={lang}
      />
    </section>
  );
}
