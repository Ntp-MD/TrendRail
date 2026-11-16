"use client";

import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/components/i18n/language-provider";

/**
 * Confirmation gate for a destructive submit button that uses `formAction` inside a shared
 * form (the items/archive rows), where `ConfirmForm` (which owns the whole form) does not
 * apply. The first click is intercepted and the styled confirm dialog is shown; only on
 * confirm do we re-click the real button, which submits the surrounding form to that
 * button's `formAction` server action.
 */
export function ConfirmButton({
  formAction,
  children,
  title,
  message,
  confirmLabel,
  danger = true,
  className,
  disabled,
}: {
  /** Server action for a `formAction` submit button (per-row delete inside a shared form). */
  formAction?: (formData: FormData) => void | Promise<void>;
  children: ReactNode;
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const t = useT();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const confirmedRef = useRef(false);
  const [open, setOpen] = useState(false);

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic click — let the formAction server action run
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
    buttonRef.current?.click();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="submit"
        formAction={formAction}
        className={className}
        disabled={disabled}
        onClick={handleClick}
      >
        {children}
      </button>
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
