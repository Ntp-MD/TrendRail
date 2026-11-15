"use client";

import { useState } from "react";

export function ClientActions() {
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
        พิมพ์ / บันทึก PDF
      </button>
      <button className="btn btn-ghost" type="button" onClick={copyLink}>
        {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
      </button>
    </div>
  );
}
