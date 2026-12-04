"use client";

import { useT } from "@/components/i18n/language-provider";

/** Completion state shown between the in-flight spinner and the dialog auto-close. */
export function ConfirmSuccess({ titleId }: { titleId?: string }) {
  const t = useT();
  return (
    <>
      <span className="notice-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <title>{t("เสร็จแล้ว")}</title>
          <path d="m5 12 4.5 4.5L19 7" />
        </svg>
      </span>
      <span className="notice-status-title" id={titleId ?? "confirm-success-title"} role="status">
        {t("เสร็จแล้ว")}
      </span>
    </>
  );
}
