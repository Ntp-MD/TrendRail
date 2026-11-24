"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";
import { ConfirmSuccess } from "./confirm-success";

/**
 * Confirmation gate for a destructive submit button that uses `formAction` inside a shared
 * form (the items/archive rows), where `ConfirmForm` (which owns the whole form) does not
 * apply. The first click is intercepted and the styled confirm dialog is shown; only on
 * confirm do we re-click the real button, which submits the surrounding form to that
 * button's `formAction` server action.
 *
 * While the confirmed action is in flight the dialog stays open with a spinner and its
 * buttons are locked, so a slow delete never looks like nothing happened.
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
  previewOnly = false,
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
  previewOnly?: boolean;
}) {
  const t = useT();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmedRef = useRef(false);
  const sawPendingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [previewPending, setPreviewPending] = useState(false);
  // This component renders the real submit button, so it can read the shared form's status.
  const { pending } = useFormStatus();
  const busy = pending || previewPending;
  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  // Show completion only after the confirmed action has actually run (busy true, then false).
  useEffect(() => {
    if (busy) {
      sawPendingRef.current = true;
      return;
    }
    if (submitted && sawPendingRef.current) {
      sawPendingRef.current = false;
      setSubmitted(false);
      setSucceeded(true);
    }
  }, [busy, submitted]);

  // The mockup has no server action, so it simulates the same process -> completion beat.
  useEffect(() => {
    if (!previewPending) return;
    const timer = window.setTimeout(() => {
      setPreviewPending(false);
      sawPendingRef.current = true;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [previewPending]);

  useEffect(() => {
    if (!succeeded) return;
    const timer = window.setTimeout(() => {
      setSucceeded(false);
      setOpen(false);
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [succeeded]);

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic click — let the formAction server action run
    }
    event.preventDefault();
    setOpen(true);
  }

  function close() {
    if (busy) return; // don't dismiss mid-action
    setOpen(false);
    setSucceeded(false);
    setPreviewPending(false);
    confirmedRef.current = false;
    buttonRef.current?.focus();
  }

  function confirm() {
    if (busy || succeeded) return;
    confirmedRef.current = true;
    setSubmitted(true);
    if (previewOnly) {
      setPreviewPending(true);
      return;
    }
    buttonRef.current?.click();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Tab") {
      const buttons =
        event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    if (event.key === "Escape" && !busy) {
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
            {succeeded ? (
              // biome-ignore lint/a11y/useKeyWithClickEvents: only stops backdrop click bubbling; not an action
              <div
                className="loading-card dialog-card confirm-success-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-success-title"
                onClick={(event) => event.stopPropagation()}
              >
                <ConfirmSuccess />
              </div>
            ) : (
              // biome-ignore lint/a11y/useKeyWithClickEvents: only stops backdrop click bubbling; not an action
              <div
                className="loading-card dialog-card"
                role="dialog"
                aria-modal="true"
                aria-busy={busy || undefined}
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
                    disabled={busy}
                  >
                    ✕
                  </button>
                </div>
                <div className="dialog-actions">
                  <button className="btn btn-ghost" type="button" onClick={close} disabled={busy}>
                    {t("ยกเลิก")}
                  </button>
                  <button
                    className={danger ? "btn btn-danger" : "btn btn-primary"}
                    type="button"
                    onClick={confirm}
                    disabled={busy}
                  >
                    {busy ? (
                      <>
                        <Spinner />
                        {t("กำลังดำเนินการ…")}
                      </>
                    ) : (
                      (confirmLabel ?? t("ยืนยัน"))
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
