import Link from "next/link";
import { notFound } from "next/navigation";

import { T } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import { itemReturnHref } from "@/lib/data/item-return";
import { getItem } from "@/lib/data/items-query";
import { sourceLabel } from "@/lib/data/live";
import { formatDate } from "@/lib/format-date";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";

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
  const writable = isWritable();
  const lang = await getLang();
  const [item, workspaceContext] = await Promise.all([getItem(id), getWorkspaceContext()]);
  if (!item) notFound();
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const editable = caps.manageItems || (writable && !workspaceContext.enabled);
  const backHref = itemReturnHref(id, view);
  const reach = Number(item.score) || 0;
  const savedOn = item.created_at ? formatDate(item.created_at, lang) : "—";

  return (
    <section className="page active" id="page-item-edit" aria-labelledby="item-detail-title">
      <div className="item-edit-card item-detail-editor">
        <header className="item-edit-header">
          <h2 id="item-detail-title">{item.title}</h2>
          <div className="item-edit-head-actions">
            <a
              className="btn btn-ghost btn-sm"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <T th="เปิดต้นฉบับ" />
            </a>
            <Link className="btn btn-ghost btn-sm" href={backHref}>
              <T th="กลับไปรายการ" />
            </Link>
          </div>
        </header>
        <form
          action={editable ? updateItem.bind(null, id, view) : undefined}
          className="item-form item-edit-form"
          aria-label={editable ? undefined : item.title}
        >
          <div className="item-edit-main">
            <label className="form-field">
              <span className="form-label">
                <T th="หัวข้อ" />
              </span>
              <input name="title" readOnly={!editable} defaultValue={item.title} required />
            </label>
            <label className="form-field form-field-wide">
              <span className="form-label">
                <T th="เนื้อหา" />
              </span>
              <textarea name="body" readOnly={!editable} defaultValue={item.body} rows={8} />
            </label>
          </div>
          <div className="form-grid item-edit-fields">
            <label className="form-field">
              <span className="form-label">
                <T th="คีย์เวิร์ด" />
              </span>
              <input name="keyword" readOnly={!editable} defaultValue={item.keyword} required />
            </label>
            <label className="form-field">
              <span className="form-label">
                <T th="ชื่อช่องหรือเพจ" />
              </span>
              <input name="author" readOnly={!editable} defaultValue={item.author} />
            </label>
            <label className="form-field">
              <span className="form-label">
                <T th="คะแนน" />
              </span>
              <input
                name="score"
                type="number"
                min="0"
                step="1"
                readOnly={!editable}
                defaultValue={Number(item.score) || 0}
              />
            </label>
          </div>
          <div className="item-edit-actions">
            {editable && (
              <SubmitButton className="btn btn-primary" pendingTh="กำลังบันทึก…">
                <T th="บันทึก" />
              </SubmitButton>
            )}
            <Link className="btn btn-ghost" href={backHref}>
              <T th={editable ? "ยกเลิก" : "กลับไปรายการ"} />
            </Link>
          </div>
        </form>
        <aside className="item-edit-facts" aria-labelledby="item-edit-facts-title">
          <h3 id="item-edit-facts-title">
            <T th="รายละเอียด" />
          </h3>
          <dl>
            <div>
              <dt>Reach</dt>
              <dd className="item-edit-reach">{reach.toLocaleString("en-US")}</dd>
            </div>
            <div>
              <dt>
                <T th="แหล่งข่าว" />
              </dt>
              <dd>
                <Link href={`/live/items?source=${encodeURIComponent(item.source)}`}>
                  {sourceLabel(item.source)}
                </Link>
              </dd>
            </div>
            {item.keyword ? (
              <div>
                <dt>
                  <T th="คีย์เวิร์ด" />
                </dt>
                <dd>
                  <Link href={`/live/items?keyword=${encodeURIComponent(item.keyword)}`}>
                    {item.keyword}
                  </Link>
                </dd>
              </div>
            ) : null}
            <div>
              <dt>
                <T th="บันทึกเมื่อ" />
              </dt>
              <dd>{savedOn === "—" ? savedOn : <time dateTime={savedOn}>{savedOn}</time>}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  );
}
