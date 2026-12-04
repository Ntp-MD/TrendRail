import Link from "next/link";

import { ConfirmForm } from "@/components/live/confirm-form";
import { ItemRows } from "@/components/live/item-rows";
import { SourceMix, sourcesOnPage } from "@/components/live/source-mix";
import { SubmitButton } from "@/components/submit-button";
import { queryItems } from "@/lib/data/items-query";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { appVariant, isWritable } from "@/lib/variant";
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
  const page = Math.max(1, Number(sp.page) || 1);
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const [data, workspaceContext] = await Promise.all([
    queryItems({ state: "trash", page, pageSize: PAGE_SIZE }),
    getWorkspaceContext(),
  ]);
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const canManage = caps.manageItems || (writable && !workspaceContext.enabled);
  return (
    <section className="page active" id="page-trash">
      <h2 className="visually-hidden">Trash</h2>
      <SourceMix
        title={lang === "th" ? "รายการในถังขยะที่แสดง" : "Deleted items on this page"}
        counts={sourcesOnPage(data.items)}
        lang={lang}
      />
      <div className="card table-panel">
        <header className="library-toolbar card-head">
          <h3>
            {trTemplate(lang, "{count} รายการ", {
              count: data.total.toLocaleString("en-US"),
            })}
          </h3>
          <span className="chart-note">Restore or delete permanently</span>
        </header>
        <div className="tbl-scroll tbl-tall">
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
                            Restore
                          </SubmitButton>
                        </form>
                        {preview ? (
                          <button className="mini-btn danger" type="button" disabled>
                            Delete forever
                          </button>
                        ) : (
                          <ConfirmForm
                            action={purgeItem.bind(null, item.id!)}
                            title={tr(lang, "ลบถาวร")}
                            message={tr(lang, "รายการนี้จะถูกลบออกจากฐานข้อมูลอย่างถาวรและกู้คืนไม่ได้")}
                            confirmLabel={tr(lang, "ลบถาวร")}
                          >
                            <button className="mini-btn danger" type="submit">
                              Delete forever
                            </button>
                          </ConfirmForm>
                        )}
                      </div>
                    )
                  : undefined
              }
            />
          ) : (
            <div className="empty">Trash is empty.</div>
          )}
        </div>
        {data.pages > 1 ? (
          <div className="pager">
            <span>
              Page {data.page} / {data.pages} · {PAGE_SIZE} items
            </span>
            <div className="pager-btns">
              {data.page > 1 ? (
                <Link href={`/live/trash?page=${data.page - 1}`}>← Previous</Link>
              ) : null}
              {data.page < data.pages ? (
                <Link href={`/live/trash?page=${data.page + 1}`}>Next →</Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
