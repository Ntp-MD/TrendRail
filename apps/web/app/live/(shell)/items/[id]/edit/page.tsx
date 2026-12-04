import Link from "next/link";
import { notFound } from "next/navigation";

import { T } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import { itemReturnHref } from "@/lib/data/item-return";
import { getItem } from "@/lib/data/items-query";
import { sourceLabel } from "@/lib/data/live";
import { appVariant, isWritable } from "@/lib/variant";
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
  const [item, workspaceContext] = await Promise.all([getItem(id), getWorkspaceContext()]);
  if (!item) notFound();
  const caps = workspaceCapabilities(workspaceContext.workspace, writable);
  const editable = caps.manageItems || (writable && !workspaceContext.enabled);
  const backHref = itemReturnHref(id, view);
  const reach = Number(item.score) || 0;
  const savedOn = (item.created_at ?? "").slice(0, 10) || "—";

  return (
    <section className="page active">
      <div className="card item-edit-card item-detail-editor">
        <div className="card-head">
          <div className="item-edit-title">
            <h3>
              <T th={editable ? "แก้ไขรายการ" : "ดูรายการ"} />
            </h3>
            <span className="chart-note">
              {sourceLabel(item.source)}
              {item.keyword ? ` · ${item.keyword}` : ""}
            </span>
          </div>
          <div className="item-edit-head-actions">
            <a
              className="btn btn-ghost btn-sm"
              href={appVariant() === "mockup" ? undefined : item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <T th="เปิดต้นฉบับ" />
            </a>
            <Link className="btn btn-ghost btn-sm" href={backHref}>
              <T th="กลับไปรายการ" />
            </Link>
          </div>
        </div>
        <div className="metric-grid">
          <div className="m">
            <span>Reach</span>
            <b>{reach.toLocaleString("en-US")}</b>
          </div>
          <Link
            className="m metric-link"
            href={`/live/items?source=${encodeURIComponent(item.source)}`}
          >
            <span>
              <T th="แหล่งข่าว" /> <i aria-hidden="true">↗</i>
            </span>
            <b>{sourceLabel(item.source)}</b>
          </Link>
          {item.keyword ? (
            <Link
              className="m metric-link"
              href={`/live/items?keyword=${encodeURIComponent(item.keyword)}`}
            >
              <span>
                <T th="คีย์เวิร์ด" /> <i aria-hidden="true">↗</i>
              </span>
              <b>{item.keyword}</b>
            </Link>
          ) : null}
          <div className="m">
            <span>
              <T th="บันทึกเมื่อ" />
            </span>
            <b>{savedOn}</b>
          </div>
        </div>
        <form
          action={editable ? updateItem.bind(null, id, view) : undefined}
          className="item-form item-edit-form"
        >
          <div className="form-grid">
            <label className="form-field">
              <span className="form-label">
                <T th="หัวข้อ" />
              </span>
              <input name="title" readOnly={!editable} defaultValue={item.title} required />
            </label>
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
          <label className="form-field form-field-wide">
            <span className="form-label">
              <T th="เนื้อหา" />
            </span>
            <textarea name="body" readOnly={!editable} defaultValue={item.body} rows={6} />
          </label>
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
      </div>
    </section>
  );
}
