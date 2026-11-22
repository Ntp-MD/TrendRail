"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/language-provider";

/** Copy-to-clipboard button for a generated AI draft (client-only clipboard access). */
export function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [blocked, setBlocked] = useState(false);

  async function copy() {
    setBlocked(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setBlocked(true);
    }
  }

  return (
    <>
      <button
        className="btn btn-ghost"
        type="button"
        style={{ padding: "6px 12px", fontSize: 12 }}
        onClick={copy}
      >
        {copied ? t("คัดลอกแล้ว") : t("คัดลอกดราฟต์")}
      </button>
      {blocked && <small role="status">{t("คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกด้วยตนเอง")}</small>}
    </>
  );
}
