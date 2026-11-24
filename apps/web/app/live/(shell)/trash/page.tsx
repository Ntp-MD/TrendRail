import Link from "next/link";

import { ConfirmForm } from "@/components/live/confirm-form";
import { ItemRows } from "@/components/live/item-rows";
import { SubmitButton } from "@/components/submit-button";
import { queryItems } from "@/lib/data/items-query";
import { appVariant } from "@/lib/variant";

import { purgeItem, restoreItem } from "../items/actions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function TrashPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await queryItems({ state: "trash", page, pageSize: PAGE_SIZE });
  const preview = appVariant() === "mockup";
  return (
    <section className="page active" id="page-trash">
      <h2 className="visually-hidden">Trash</h2>
      <div className="card table-panel">
        <div className="card-head">
          <h3>Trash ({data.total.toLocaleString("en-US")})</h3>
          <span className="chart-note">Restore or delete permanently</span>
        </div>
        <div className="tbl-scroll tbl-tall">
          {data.items.length ? (
            <ItemRows
              items={data.items}
              actions={(item) => (
                <div className="row-actions">
                  <form action={preview ? undefined : restoreItem.bind(null, item.id!)}>
                    <SubmitButton className="mini-btn" disabled={preview} pendingTh="กำลังดำเนินการ…">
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
                      title="Delete forever"
                      message="This permanently removes the item from the database. It cannot be undone."
                      confirmLabel="Delete forever"
                    >
                      <button className="mini-btn danger" type="submit">
                        Delete forever
                      </button>
                    </ConfirmForm>
                  )}
                </div>
              )}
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
