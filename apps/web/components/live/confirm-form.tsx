"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";
import { ConfirmSuccess } from "./confirm-success";

/**
 * Reports the enclosing server-action form's pending flag up to a parent via
 * `onChange`, so a dialog rendered outside the `<form>` can show progress while
 * the action runs. Must be rendered inside the `<form>`.
 */
function FormStatusSync({ onChange }: { onChange: (pending: boolean) => void }) {
  const { pending } = useFormStatus();
  useEffect(() => {
    onChange(pending);
  }, [pending, onChange]);
  return null;
}

/**
 * Confirmation gate for destructive server-action forms (CMS best practice: permanent
 * delete / purge / prune / revoke / remove never fire on a single click).
 *
 * Wrap an existing `<form action={serverAction}>`: the first submit is intercepted and the
 * styled confirm dialog is shown; only on confirm does the real form submit (via
 * requestSubmit, so hidden fields and `formAction` bindings are preserved). Cancel, the ✕
 * button, Escape and a backdrop click all dismiss without submitting.
 *
 * While the confirmed action is in flight the dialog stays open with a spinner and its
 * buttons are locked, so a slow delete never looks like nothing happened.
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
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const sawPendingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [succeeded, setSucceeded] = useState(false);

  // The dialog is modal: move focus into it on open and return it to the trigger on close.
  useEffect(() => {
    if (open) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      cancelRef.current?.focus();
      return;
    }
    const trigger = triggerRef.current;
    if (trigger) {
      trigger.focus();
      triggerRef.current = null;
    }
  }, [open]);

  // Show completion only after the confirmed action has actually run (pending true, then false).
  useEffect(() => {
    if (pending) {
      sawPendingRef.current = true;
      return;
    }
    if (submitted && sawPendingRef.current) {
      sawPendingRef.current = false;
      setSubmitted(false);
      setSucceeded(true);
    }
  }, [pending, submitted]);

  useEffect(() => {
    if (!succeeded) return;
    const timer = window.setTimeout(() => {
      setSucceeded(false);
      setOpen(false);
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [succeeded]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic submit — let the server action run
    }
    event.preventDefault();
    setOpen(true);
  }

  function close() {
    if (pending) return; // don't dismiss mid-action
    setOpen(false);
    setSucceeded(false);
    confirmedRef.current = false;
  }

  function trapFocus(event: React.KeyboardEvent) {
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function confirm() {
    confirmedRef.current = true;
    setSubmitted(true);
    formRef.current?.requestSubmit();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape" && !pending) {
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
        <FormStatusSync onChange={setPending} />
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
            {succeeded ? (
              <div
                ref={dialogRef}
                className="loading-card dialog-card confirm-success-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-success-title"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={trapFocus}
              >
                <ConfirmSuccess />
              </div>
            ) : (
              <div
                ref={dialogRef}
                className="loading-card dialog-card"
                role="dialog"
                aria-modal="true"
                aria-busy={pending || undefined}
                aria-labelledby="confirm-title"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={trapFocus}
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
                    disabled={pending}
                  >
                    ✕
                  </button>
                </div>
                <div className="dialog-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    onClick={close}
                    disabled={pending}
                  >
                    {t("ยกเลิก")}
                  </button>
                  <button
                    className={danger ? "btn btn-danger" : "btn btn-primary"}
                    type="button"
                    onClick={confirm}
                    disabled={pending}
                  >
                    {pending ? (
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
