"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/language-provider";

export function ClientActions() {
  const t = useT();
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked; the URL stays selectable.
    }
  }

  return (
    <div className="client-actions client-print-hide">
      <button className="btn btn-primary" type="button" onClick={() => window.print()}>
        {t("พิมพ์ / บันทึก PDF")}
      </button>
      <button className="btn btn-ghost" type="button" onClick={copyLink}>
        {copied ? t("คัดลอกแล้ว") : t("คัดลอกลิงก์")}
      </button>
    </div>
  );
}
