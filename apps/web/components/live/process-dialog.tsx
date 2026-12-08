"use client";

import { type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";
import { ConfirmSuccess } from "./confirm-success";

export type ProcessPhase = "confirm" | "working" | "done" | "error";

export type ActionOutcome = { ok?: boolean; error?: string };

/** A server action is always async; `void` covers actions that only revalidate. */
export type FormAction = (formData: FormData) => Promise<ActionOutcome> | Promise<void>;

export type ProcessActionResult =
  | "done"
  | "redirected"
  | {
      ok: false;
      error?: string;
    };

/** Recognizes Next.js redirect/not-found sentinels thrown by server actions. */
export function isNextRedirectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND"))
  );
}

/**
 * Runs a server action and classifies its outcome without inferring success from
 * a spinner toggling off. Redirects are rethrown or reported as `"redirected"`
 * so callers never show a false completion card over an error redirect.
 */
export async function executeProcessAction(
  action: FormAction,
  formData: FormData,
): Promise<ProcessActionResult> {
  const beforeUrl = typeof window !== "undefined" ? window.location.href : "";
  try {
    const outcome = await action(formData);
    if (outcome && typeof outcome === "object" && outcome.ok === false) {
      return {
        ok: false,
        error: typeof outcome.error === "string" ? outcome.error : undefined,
      };
    }
    if (typeof window !== "undefined" && window.location.href !== beforeUrl) {
      return "redirected";
    }
    return "done";
  } catch (error) {
    if (isNextRedirectError(error)) throw error;
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : undefined,
    };
  }
}

/**
 * Shared native `<dialog>` card for destructive confirmations (Tier 2) and slow
 * multi-second processes (Tier 3). Focus returns to the invoking control on close.
 */
export function ProcessDialog({
  open,
  phase,
  title,
  subtitle,
  workingTitle,
  workingSubtitle,
  errorText,
  onClose,
  onRetry,
  actions,
  cancelRef,
  allowHideWhileWorking = false,
  hideLabel,
}: {
  open: boolean;
  phase: ProcessPhase;
  title: string;
  subtitle?: string;
  workingTitle?: string;
  workingSubtitle?: string;
  errorText?: string | null;
  onClose: () => void;
  onRetry?: () => void;
  actions?: ReactNode;
  cancelRef?: RefObject<HTMLButtonElement | null>;
  allowHideWhileWorking?: boolean;
  hideLabel?: string;
}) {
  const t = useT();
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const errorCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal?.();
    return () => {
      if (dialog.open) dialog.close?.();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (phase === "confirm") {
      cancelRef?.current?.focus();
    } else if (phase === "error") {
      errorCloseRef.current?.focus();
    }
  }, [open, phase, cancelRef]);

  if (!open) return null;

  const working = phase === "working";
  const locked = working && !allowHideWhileWorking;
  const hasSubtitle =
    phase === "confirm" ? Boolean(subtitle) : phase === "working" || phase === "error";

  const dialog = (
    // biome-ignore lint/a11y/useKeyWithClickEvents: native dialog handles Escape via onCancel; backdrop click closes outside the card
    <dialog
      ref={dialogRef}
      className="process-dialog"
      data-phase={phase}
      aria-busy={working || undefined}
      aria-labelledby={titleId}
      aria-describedby={hasSubtitle ? subtitleId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !locked) {
          onClose();
        }
      }}
    >
      <div className="process-dialog-body">
        {phase === "done" ? (
          <div className="confirm-success-card">
            <ConfirmSuccess titleId={titleId} />
          </div>
        ) : phase === "working" ? (
          <>
            <div className="process-dialog-head" role="status">
              <span className="process-dialog-icon" aria-hidden="true">
                <Spinner />
              </span>
              <div className="process-dialog-copy">
                <div className="loading-title" id={titleId}>
                  {workingTitle ?? title}
                </div>
                <div className="loading-sub" id={subtitleId}>
                  {workingSubtitle ?? subtitle ?? t("กรุณารอสักครู่ อย่าปิดหน้าต่างนี้")}
                </div>
              </div>
            </div>
            <progress className="visually-hidden" aria-labelledby={titleId} />
            <div className="queue-submit-track" aria-hidden="true">
              <span />
            </div>
            {allowHideWhileWorking ? (
              <div className="dialog-actions">
                <button className="btn btn-ghost" type="button" onClick={onClose}>
                  {hideLabel ?? t("ซ่อนไว้เบื้องหลัง")}
                </button>
              </div>
            ) : null}
          </>
        ) : phase === "error" ? (
          <>
            <div className="process-dialog-head" role="alert">
              <span className="process-dialog-icon is-error" aria-hidden="true">
                !
              </span>
              <div className="process-dialog-copy">
                <div className="loading-title" id={titleId}>
                  {t("ดำเนินการไม่สำเร็จ")}
                </div>
                <div className="loading-sub" id={subtitleId}>
                  {errorText || t("ดำเนินการไม่สำเร็จ กรุณาลองใหม่")}
                </div>
              </div>
              <button
                ref={errorCloseRef}
                className="btn btn-ghost notes-close"
                type="button"
                aria-label={t("ปิด")}
                onClick={onClose}
              >
                ✕
              </button>
            </div>
            <div className="dialog-actions">
              <button className="btn btn-ghost" type="button" onClick={onClose}>
                {t("ปิด")}
              </button>
              {onRetry ? (
                <button className="btn btn-primary" type="button" onClick={onRetry}>
                  {t("ลองอีกครั้ง")}
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="process-dialog-head">
              <div>
                <div className="loading-title" id={titleId}>
                  {title}
                </div>
                {subtitle ? (
                  <div className="loading-sub" id={subtitleId}>
                    {subtitle}
                  </div>
                ) : null}
              </div>
              <button
                ref={cancelRef}
                className="btn btn-ghost notes-close"
                type="button"
                aria-label={t("ปิด")}
                onClick={onClose}
              >
                ✕
              </button>
            </div>
            {actions ? <div className="dialog-actions">{actions}</div> : null}
          </>
        )}
      </div>
    </dialog>
  );

  return typeof document !== "undefined" ? createPortal(dialog, document.body) : dialog;
}
