import Link from "next/link";
import { notFound } from "next/navigation";

import { T } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import { itemReturnHref } from "@/lib/data/item-return";
import { getItem } from "@/lib/data/items-query";
import { sourceLabel } from "@/lib/data/live";
import { isWritable } from "@/lib/variant";

import { updateItem } from "../../actions";

export const dynamic = "force-dynamic";

export default async function EditItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const rawView = (await searchParams).view;
  const view = typeof rawView === "string" ? rawView : "";
  const editable = isWritable();
  const item = await getItem(id);
  if (!item) notFound();

  return (
    <section className="page active">
      <div className="card">
        <div className="card-head">
          <h3>
            <T th={editable ? "แก้ไขรายการ" : "ดูรายการ"} />
          </h3>
          <span className="chart-note">{sourceLabel(item.source)}</span>
        </div>
        <form action={editable ? updateItem.bind(null, id, view) : undefined} className="item-form">
          <label>
            <T th="คีย์เวิร์ด" />
            <input name="keyword" readOnly={!editable} defaultValue={item.keyword} required />
          </label>
          <label>
            <T th="หัวข้อ" />
            <input name="title" readOnly={!editable} defaultValue={item.title} required />
          </label>
          <label>
            <T th="เนื้อหา" />
            <textarea name="body" readOnly={!editable} defaultValue={item.body} rows={3} />
          </label>
          <label>
            <T th="ชื่อช่องหรือเพจ" />
            <input name="author" readOnly={!editable} defaultValue={item.author} />
          </label>
          <label>
            <T th="คะแนน" />
            <input
              name="score"
              type="number"
              min="0"
              step="1"
              readOnly={!editable}
              defaultValue={Number(item.score) || 0}
            />
          </label>
          <div className="row-actions">
            {editable && (
              <SubmitButton pendingTh="กำลังบันทึก…">
                <T th="บันทึก" />
              </SubmitButton>
            )}
            <Link className="btn btn-ghost" href={itemReturnHref(id, view)}>
              <T th={editable ? "ยกเลิก" : "กลับไปรายการ"} />
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
