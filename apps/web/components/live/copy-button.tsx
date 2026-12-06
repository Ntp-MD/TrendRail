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

  const label = copied ? t("คัดลอกแล้ว") : t("คัดลอกดราฟต์");

  return (
    <>
      <button
        className={copied ? "btn btn-ghost btn-sm is-confirmed" : "btn btn-ghost btn-sm"}
        type="button"
        aria-label={label}
        onClick={copy}
      >
        <span className={copied ? "icon-swap is-swapped" : "icon-swap"} aria-hidden="true">
          <svg
            className="icon-swap-a"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </svg>
          <svg
            className="icon-swap-b"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>
        <span>{label}</span>
      </button>
      {blocked && <small role="status">{t("คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกด้วยตนเอง")}</small>}
    </>
  );
}
