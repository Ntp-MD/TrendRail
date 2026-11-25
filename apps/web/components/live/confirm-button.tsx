"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/language-provider";
import {
  type ActionOutcome,
  executeProcessAction,
  ProcessDialog,
  type ProcessPhase,
} from "./process-dialog";

/**
 * Confirmation gate for a destructive submit button that uses `formAction` inside a shared
 * form (the items/bulk rows), where `ConfirmForm` (which owns the whole form) does not
 * apply. The first click is intercepted and the styled confirm dialog is shown; only on
 * confirm do we re-click the real button, which submits the surrounding form to that
 * button's `formAction` server action.
 *
 * Completion is driven directly from this button's own execution outcome (never from the
 * shared form's `useFormStatus`) so sibling buttons cannot trigger false completion.
 */
export function ConfirmButton({
  formAction,
  children,
  title,
  message,
  confirmLabel,
  workingTitle,
  danger = true,
  className,
  disabled,
  previewOnly = false,
}: {
  /** Server action for a `formAction` submit button (per-row delete inside a shared form). */
  formAction?: (formData: FormData) => void | Promise<ActionOutcome>;
  children: ReactNode;
  title: string;
  message?: string;
  confirmLabel?: string;
  workingTitle?: string;
  danger?: boolean;
  className?: string;
  disabled?: boolean;
  previewOnly?: boolean;
}) {
  const t = useT();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<ProcessPhase>("confirm");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const busy = previewPending || phase === "working";

  // The mockup has no server action, so it simulates the same process -> completion beat.
  useEffect(() => {
    if (!previewPending) return;
    const timer = window.setTimeout(() => {
      setPreviewPending(false);
      setPhase("done");
    }, 450);
    return () => window.clearTimeout(timer);
  }, [previewPending]);

  useEffect(() => {
    if (!open || phase !== "done") return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      setPhase("confirm");
    }, 900);
    return () => window.clearTimeout(timer);
  }, [open, phase]);

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return; // second, programmatic click — let the formAction server action run
    }
    event.preventDefault();
    setPhase("confirm");
    setErrorText(null);
    setOpen(true);
  }

  async function runFormAction(formData: FormData) {
    if (!formAction) return;
    setPhase("working");
    setErrorText(null);
    try {
      const outcome = await executeProcessAction(formAction, formData);
      if (outcome === "redirected") {
        setOpen(false);
        setPhase("confirm");
        return;
      }
      if (outcome === "done") {
        setPhase("done");
        return;
      }
      setErrorText(outcome.error ?? null);
      setPhase("error");
    } catch (error) {
      setOpen(false);
      setPhase("confirm");
      throw error;
    }
  }

  function close() {
    if (busy) return; // don't dismiss mid-action
    setOpen(false);
    setPhase("confirm");
    setErrorText(null);
    setPreviewPending(false);
    confirmedRef.current = false;
  }

  function confirm() {
    if (busy || phase === "done") return;
    setPhase("working");
    setErrorText(null);
    if (previewOnly) {
      setPreviewPending(true);
      return;
    }
    if (!formAction) {
      setOpen(false);
      setPhase("confirm");
      return;
    }
    confirmedRef.current = true;
    buttonRef.current?.click();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="submit"
        formAction={formAction ? runFormAction : undefined}
        className={className}
        disabled={disabled}
        onClick={handleClick}
      >
        {children}
      </button>
      <ProcessDialog
        open={open}
        phase={phase}
        title={title}
        subtitle={message}
        workingTitle={workingTitle ?? t("กำลังดำเนินการ…")}
        errorText={errorText}
        onClose={close}
        onRetry={confirm}
        cancelRef={cancelRef}
        actions={
          <>
            <button className="btn btn-ghost" type="button" onClick={close} disabled={busy}>
              {t("ยกเลิก")}
            </button>
            <button
              className={danger ? "btn btn-danger" : "btn btn-primary"}
              type="button"
              onClick={confirm}
              disabled={busy}
            >
              {confirmLabel ?? t("ยืนยัน")}
            </button>
          </>
        }
      />
    </>
  );
}
