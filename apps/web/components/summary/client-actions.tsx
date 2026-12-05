"use client";

import { useEffect, useState } from "react";

import { useLang, useT } from "@/components/i18n/language-provider";

export function ClientActions() {
  const t = useT();
  const lang = useLang();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="client-actions client-print-hide">
      <button className="btn btn-primary" type="button" onClick={() => window.print()}>
        {t("พิมพ์ / บันทึก PDF")}
      </button>
      <button className="btn btn-ghost" type="button" onClick={copyLink}>
        {status === "copied" ? t("คัดลอกแล้ว") : t("คัดลอกลิงก์")}
      </button>
      <span
        className={status === "failed" ? "client-action-status" : "visually-hidden"}
        role="status"
      >
        {status === "copied" ? t("คัดลอกแล้ว") : null}
        {status === "failed"
          ? lang === "th"
            ? "คัดลอกไม่ได้ คัดลอกลิงก์จากแถบที่อยู่ของเบราว์เซอร์ได้"
            : "Copy was blocked. Copy the link from your browser’s address bar."
          : null}
      </span>
    </div>
  );
}
