"use client";

import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/components/i18n/language-provider";

/**
 * Confirmation gate for destructive server-action forms (CMS best practice: permanent
 * delete / purge / prune / revoke / remove never fire on a single click).
 *
 * Wrap an existing `<form action={serverAction}>`: the first submit is intercepted and the
 * styled confirm dialog is shown; only on confirm does the real form submit (via
 * requestSubmit, so hidden fields and `formAction` bindings are preserved). Cancel, the ✕
 * button, Escape and a backdrop click all dismiss without submitting.
 *
 * Reuses the dialog classes already staged in layout.css (`.loading-overlay`, `.dialog-card`,
 * `.dialog-actions`, `.notes-close`) so it matches the legacy app's confirm dialog.
 */
export function ConfirmForm({
  action,
  children,
  title,
  message,
  confirmLabel,
  danger = true,
  className,
  hidden = false,
}: {
  action: (formData: FormData) => void | Promise<void>;
  children: ReactNode;
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  className?: string;
  /** Hide the whole form (permission-based UI discovery); server actions still enforce. */
  hidden?: boolean;
}) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const confirmedRef = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic submit — let the server action run
    }
    event.preventDefault();
    setOpen(true);
  }

  function close() {
    setOpen(false);
    confirmedRef.current = false;
  }

  function confirm() {
    confirmedRef.current = true;
    setOpen(false);
    formRef.current?.requestSubmit();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  }

  return (
    <>
      <form
        ref={formRef}
        action={action}
        className={className}
        hidden={hidden}
        onSubmit={handleSubmit}
      >
        {children}
      </form>
      {open &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-close; the dialog has its own buttons
          <div
            className="loading-overlay"
            role="presentation"
            onClick={close}
            onKeyDown={onKeyDown}
          >
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: only stops backdrop click bubbling; not an action */}
            <div
              className="loading-card dialog-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="loading-head">
                <div>
                  <div className="loading-title" id="confirm-title">
                    {title}
                  </div>
                  {message ? <div className="loading-sub">{message}</div> : null}
                </div>
                <button
                  className="btn btn-ghost notes-close"
                  type="button"
                  aria-label={t("ปิด")}
                  ref={cancelRef}
                  onClick={close}
                >
                  ✕
                </button>
              </div>
              <div className="dialog-actions">
                <button className="btn btn-ghost" type="button" onClick={close}>
                  {t("ยกเลิก")}
                </button>
                <button
                  className={danger ? "btn btn-danger" : "btn btn-primary"}
                  type="button"
                  onClick={confirm}
                >
                  {confirmLabel ?? t("ยืนยัน")}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
