"use client";

import { useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import { trTemplate } from "@/lib/i18n";
import { ConfirmButton } from "./confirm-button";

type Action = (form: FormData) => Promise<void>;

export function ItemSelectionBar({
  remove,
  move,
  preview = false,
}: {
  remove?: Action;
  move?: Action;
  preview?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const lang = useLang();
  const t = useT();
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const sync = () => setCount(form.querySelectorAll('input[name="ids"]:checked').length);
    sync();
    form.addEventListener("change", sync);
    return () => form.removeEventListener("change", sync);
  }, []);
  function clear() {
    const form = ref.current?.closest("form");
    if (!form) return;
    for (const input of form.querySelectorAll<HTMLInputElement>('input[name="ids"]:checked'))
      input.checked = false;
    form.dispatchEvent(new Event("change", { bubbles: true }));
    form.querySelector<HTMLInputElement>("thead input")?.focus();
  }
  const vars = { count: count.toLocaleString(lang) };
  const summaryText = count > 0 ? trTemplate(lang, "เลือก {count} รายการในหน้านี้", vars) : "";
  return (
    <>
      <span className="visually-hidden" aria-live="polite">
        {summaryText}
      </span>
      <div className="bulk-bar bulk-bar-live" ref={ref} hidden={!count}>
        <strong>{trTemplate(lang, "เลือก {count} รายการในหน้านี้", vars)}</strong>
        <button type="button" className="btn btn-ghost" onClick={clear}>
          {t("ล้างการเลือก")}
        </button>
        <SubmitButton
          className="btn btn-ghost"
          pendingTh="กำลังดำเนินการ…"
          disabled={preview || !count}
        >
          {t("เก็บเข้าคลัง")}
        </SubmitButton>
        <ConfirmButton
          formAction={remove}
          className="btn btn-ghost"
          disabled={!count}
          previewOnly={preview}
          title={trTemplate(lang, "ย้าย {count} รายการไปถังขยะ?", vars)}
          message={t("กู้คืนรายการจากถังขยะได้ภายใน 7 วัน")}
          confirmLabel={t("ย้ายไปถังขยะ")}
        >
          {t("ลบที่เลือก")}
        </ConfirmButton>
        <input
          name="to_keyword"
          placeholder={t("ย้ายไป keyword…")}
          aria-label={t("ย้ายไป keyword…")}
          disabled={preview}
        />
        <SubmitButton
          className="btn btn-ghost"
          pendingTh="กำลังย้าย…"
          formAction={move}
          disabled={preview || !count}
        >
          {t("ย้าย")}
        </SubmitButton>
      </div>
    </>
  );
}
