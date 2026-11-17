"use client";

import { createPortal, useFormStatus } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";

/**
 * Modal loading overlay for the Search Now (collect) form.
 *
 * Rendered *inside* the `<form action={enqueueFetch}>` so `useFormStatus` can see the
 * server action's pending flag. While the action is in flight it portals a full-screen
 * overlay with a spinner, so clicking Search Now gives immediate feedback instead of a
 * dead click before the redirect to `?job=<id>`.
 *
 * Uses the same `.loading-overlay` / `.loading-card` dialog classes as the confirm and
 * notes dialogs, so it matches the rest of the app. On mockup the submit button is
 * disabled, the form never submits, and this stays hidden.
 */
export function SearchPendingOverlay() {
  const t = useT();
  const { pending } = useFormStatus();

  if (!pending) return null;

  return createPortal(
    <div className="loading-overlay" role="presentation">
      <div
        className="loading-card dialog-card"
        role="dialog"
        aria-modal="true"
        aria-busy="true"
        aria-labelledby="search-pending-title"
      >
        <div className="loading-head">
          <div>
            <div className="loading-title" id="search-pending-title">
              <Spinner /> {t("กำลังเข้าคิวค้นหา…")}
            </div>
            <div className="loading-sub">{t("เริ่มค้นหาด้วยตนเอง")}</div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
