"use client";

import { ConfirmForm } from "@/components/live/confirm-form";
import { SubmitButton } from "@/components/submit-button";

export function RailMemorySettings({
  enabled,
  memories,
  canManage,
  preview,
  lang,
  onEnabledChange,
  onClear,
}: {
  enabled: boolean;
  memories: Array<{
    id: string;
    kind: "summary" | "preference";
    content: string;
    expiresAt: string;
  }>;
  canManage: boolean;
  preview: boolean;
  lang: "th" | "en";
  onEnabledChange: (form: FormData) => void | Promise<void>;
  onClear: () => void | Promise<void>;
}) {
  const text = (th: string, en: string) => (lang === "th" ? th : en);
  if (!canManage && !preview) return null;
  return (
    <section className="card stack" id="rail-memory-settings" aria-labelledby="rail-memory-title">
      <div className="card-head">
        <h2 id="rail-memory-title">{text("ความจำของ Rail", "Rail memory")}</h2>
        <span className="pill pill-gray">
          {preview
            ? text("ตัวอย่าง", "Preview")
            : enabled
              ? text("เปิดใช้งาน", "Enabled")
              : text("ปิดอยู่", "Disabled")}
        </span>
      </div>
      <p className="chart-note chart-note-wrap">
        {text(
          "Rail จดจำเพียงข้อมูลที่ยืนยันแล้วในบัญชีและพื้นที่ทำงานนี้ สรุปบทสนทนาถูกเก็บ 30 วัน และความชอบถูกเก็บ 90 วัน คุณสามารถปิดหรือล้างได้ทุกเมื่อ",
          "Rail remembers only confirmed facts for this account and workspace. Conversation summaries expire after 30 days and preferences after 90 days. You can disable or clear them at any time.",
        )}
      </p>
      <form action={onEnabledChange} className="cluster">
        <label className="check-hit">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={enabled}
            disabled={preview || !canManage}
          />
          {text("อนุญาตให้ Rail ใช้ความจำ", "Allow Rail to use memory")}
        </label>
        <SubmitButton disabled={preview || !canManage}>{text("บันทึก", "Save")}</SubmitButton>
      </form>
      {memories.length ? (
        <ul className="stack stack-xs">
          {memories.map((memory) => (
            <li className="record" key={memory.id}>
              <div className="record-main">
                <strong>
                  {memory.kind === "summary"
                    ? text("สรุปบทสนทนา", "Conversation summary")
                    : text("ความชอบที่ยืนยัน", "Confirmed preference")}
                </strong>
                <span className="record-meta">{memory.content}</span>
                <span className="record-meta">
                  {text("หมดอายุ", "Expires")}{" "}
                  {new Date(memory.expiresAt).toLocaleDateString(
                    lang === "th" ? "th-TH" : "en-GB",
                    { timeZone: "UTC", dateStyle: "medium" },
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="chart-note">
          {text("ยังไม่มีข้อมูลความจำที่ยืนยัน", "No confirmed memory is stored.")}
        </p>
      )}
      {memories.length && canManage && !preview ? (
        <ConfirmForm
          action={onClear}
          title={text("ล้างความจำของ Rail", "Clear Rail memory")}
          message={text(
            "รายการความจำทั้งหมดในบัญชีนี้จะถูกลบถาวร",
            "All memory for this account will be permanently deleted.",
          )}
          confirmLabel={text("ล้างความจำ", "Clear memory")}
        >
          <SubmitButton className="btn btn-danger">
            {text("ล้างความจำ", "Clear memory")}
          </SubmitButton>
        </ConfirmForm>
      ) : null}
    </section>
  );
}
